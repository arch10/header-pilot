import { setState } from '../storage';
import type { AppState, HeaderRule } from '../types';
import { isHeaderRule } from '../validation';

export const ALL_RESOURCE_TYPES: chrome.declarativeNetRequest.ResourceType[] = [
  chrome.declarativeNetRequest.ResourceType.MAIN_FRAME,
  chrome.declarativeNetRequest.ResourceType.SUB_FRAME,
  chrome.declarativeNetRequest.ResourceType.STYLESHEET,
  chrome.declarativeNetRequest.ResourceType.SCRIPT,
  chrome.declarativeNetRequest.ResourceType.IMAGE,
  chrome.declarativeNetRequest.ResourceType.FONT,
  chrome.declarativeNetRequest.ResourceType.OBJECT,
  chrome.declarativeNetRequest.ResourceType.XMLHTTPREQUEST,
  chrome.declarativeNetRequest.ResourceType.PING,
  chrome.declarativeNetRequest.ResourceType.CSP_REPORT,
  chrome.declarativeNetRequest.ResourceType.MEDIA,
  chrome.declarativeNetRequest.ResourceType.WEBSOCKET,
  chrome.declarativeNetRequest.ResourceType.OTHER,
];

export function computeEffectiveRules(state: AppState): HeaderRule[] {
  if (!state.globalEnabled) return [];
  const activeProfile = state.profiles.find((p) => p.id === state.activeProfileId);
  if (!activeProfile) return [];
  // Response-header modification is disabled for now — inert until re-enabled.
  return activeProfile.rules.filter((r) => isHeaderRule(r) && r.enabled && r.target === 'request');
}

function buildConditionBase(): Pick<chrome.declarativeNetRequest.RuleCondition, 'resourceTypes'> {
  return { resourceTypes: ALL_RESOURCE_TYPES };
}

/**
 * Builds one DNR rule per pattern (or exactly one for scope === 'all'), allocating
 * fresh integer IDs starting at `startId`. Returns the rules plus the next free ID.
 */
function buildDnrRulesForHeaderRule(
  rule: HeaderRule,
  startId: number,
): { dnrRules: chrome.declarativeNetRequest.Rule[]; nextId: number } {
  const headerInfo: chrome.declarativeNetRequest.ModifyHeaderInfo = {
    header: rule.name,
    operation: rule.operation,
    ...(rule.operation !== 'remove' && { value: rule.value }),
  };

  const action: chrome.declarativeNetRequest.RuleAction = {
    type: chrome.declarativeNetRequest.RuleActionType.MODIFY_HEADERS,
    ...(rule.target === 'request'
      ? { requestHeaders: [headerInfo] }
      : { responseHeaders: [headerInfo] }),
  };

  const conditions: chrome.declarativeNetRequest.RuleCondition[] =
    rule.scope === 'all'
      ? [{ urlFilter: '*', ...buildConditionBase() }]
      : (rule.patterns ?? [])
          .filter((pattern) => pattern.value !== '')
          .map((pattern) =>
            pattern.isRegex
              ? { regexFilter: pattern.value, ...buildConditionBase() }
              : { urlFilter: pattern.value, ...buildConditionBase() },
          );

  let id = startId;
  const dnrRules: chrome.declarativeNetRequest.Rule[] = conditions.map((condition) => ({
    id: id++,
    priority: 1,
    action,
    condition,
  }));

  return { dnrRules, nextId: id };
}

export type SyncResult = Pick<
  AppState,
  'dnrRuleMap' | 'nextDnrRuleId' | 'lastSyncError' | 'ruleErrors'
>;

interface PendingRule {
  ruleId: string;
  dnrRule: chrome.declarativeNetRequest.Rule;
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/**
 * Chrome rejects a whole update if any single rule is invalid, which would leave
 * the previous rules live. When that happens, clear them and add one at a time
 * so only the offending rules are left out.
 */
async function applyRules(
  removeRuleIds: number[],
  pending: PendingRule[],
): Promise<{ applied: PendingRule[]; ruleErrors: Record<string, string> }> {
  try {
    await chrome.declarativeNetRequest.updateDynamicRules({
      removeRuleIds,
      addRules: pending.map((p) => p.dnrRule),
    });
    return { applied: pending, ruleErrors: {} };
  } catch {
    await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds });
  }

  const applied: PendingRule[] = [];
  const ruleErrors: Record<string, string> = {};
  for (const item of pending) {
    try {
      await chrome.declarativeNetRequest.updateDynamicRules({ addRules: [item.dnrRule] });
      applied.push(item);
    } catch (err) {
      // The DNR id in Chrome's message means nothing to the user.
      ruleErrors[item.ruleId] = errorMessage(err).replace(/^Rule with id \d+ /, 'Rule ');
    }
  }
  return { applied, ruleErrors };
}

export async function syncRules(state: AppState): Promise<SyncResult> {
  const effective = computeEffectiveRules(state);

  // Trust DNR, not our bookkeeping. If storage got cleared, the extension was
  // reloaded, or a previous sync half-failed, `state.dnrRuleMap` won't cover
  // every existing DNR rule — and any surviving rule whose ID collides with a
  // freshly-allocated one throws "Rule with id N does not have a unique ID".
  const existingRules = await chrome.declarativeNetRequest.getDynamicRules();
  const removeRuleIds = existingRules.map((r) => r.id);
  const highestExistingId = removeRuleIds.reduce((max, id) => Math.max(max, id), 0);

  // Allocate above both our own counter and any observed live IDs, so if a
  // remove-then-add gets reordered we still don't collide.
  let nextId = Math.max(state.nextDnrRuleId, highestExistingId + 1);
  const pending: PendingRule[] = [];

  for (const rule of effective) {
    if (!rule.name) continue;
    if (rule.operation !== 'remove' && !rule.value) continue;

    const { dnrRules, nextId: newNextId } = buildDnrRulesForHeaderRule(rule, nextId);
    nextId = newNextId;
    pending.push(...dnrRules.map((dnrRule) => ({ ruleId: rule.id, dnrRule })));
  }

  try {
    const { applied, ruleErrors } = await applyRules(removeRuleIds, pending);
    const dnrRuleMap: Record<string, number[]> = {};
    for (const { ruleId, dnrRule } of applied) {
      dnrRuleMap[ruleId] = [...(dnrRuleMap[ruleId] ?? []), dnrRule.id];
    }
    return { dnrRuleMap, nextDnrRuleId: nextId, lastSyncError: null, ruleErrors };
  } catch (err) {
    // Not even the old rules could be removed, so the previous bookkeeping still holds.
    return {
      dnrRuleMap: state.dnrRuleMap,
      nextDnrRuleId: state.nextDnrRuleId,
      lastSyncError: errorMessage(err),
      ruleErrors: {},
    };
  }
}

/**
 * Runs syncRules against the latest persisted state and writes the resulting
 * dnrRuleMap/nextDnrRuleId/lastSyncError/ruleErrors back to storage. Safe to call from any
 * trigger (storage change, onStartup, onInstalled) — always re-reads state fresh
 * since the service worker is ephemeral and must not cache state across events.
 */
export async function resyncFromStorage(state: AppState): Promise<AppState> {
  const result = await syncRules(state);
  return setState(result);
}

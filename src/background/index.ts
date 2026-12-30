import type { UnsavedEdit } from '../messages';
import { updatePattern, updateRule } from '../popup/stateOps';
import { getState, subscribe, updateState } from '../storage';
import type { AppState } from '../types';
import { resyncFromStorage } from './syncRules';

const ICONS_ENABLED = {
  16: '/icons/icon-16.png',
  32: '/icons/icon-32.png',
  48: '/icons/icon-48.png',
  128: '/icons/icon-128.png',
};

const ICONS_DISABLED = {
  16: '/icons/icon-16-disabled.png',
  32: '/icons/icon-32-disabled.png',
  48: '/icons/icon-48-disabled.png',
  128: '/icons/icon-128-disabled.png',
};

/** Signature of the fields that actually affect which DNR rules should exist. */
function rulesSignature(state: AppState): string {
  return JSON.stringify({
    globalEnabled: state.globalEnabled,
    activeProfileId: state.activeProfileId,
    profiles: state.profiles,
  });
}

function applyEdit(edit: UnsavedEdit): (state: AppState) => AppState {
  return (state) =>
    edit.type === 'rule'
      ? updateRule(state, edit.ruleId, edit.patch)
      : updatePattern(state, edit.ruleId, edit.index, edit.patch);
}

async function updateToolbarIcon(state: AppState): Promise<void> {
  await chrome.action.setIcon({ path: state.globalEnabled ? ICONS_ENABLED : ICONS_DISABLED });
}

// Overlapping syncs would allocate the same DNR ids and undo each other's work, so
// run them in order. Safe to lose with the worker: every sync re-reads storage.
let syncQueue: Promise<void> = Promise.resolve();

function runSync(): Promise<void> {
  const run = syncQueue.then(async () => {
    const synced = await resyncFromStorage(await getState());
    await updateToolbarIcon(synced);
  });
  syncQueue = run.catch(() => {});
  return run;
}

chrome.runtime.onInstalled.addListener(() => {
  void (async () => {
    // getState falls back to defaults with random ids; store them so they stay stable.
    await updateState((current) => current);
    await runSync();
  })();
});

chrome.runtime.onStartup.addListener(() => {
  void runSync();
});

subscribe((newState, oldState) => {
  // A resync writes its bookkeeping (dnrRuleMap, ruleErrors, etc.) back to storage,
  // which re-fires onChanged. If only those bookkeeping fields changed (not the rules
  // that actually matter), skip re-syncing to avoid looping forever.
  if (oldState && rulesSignature(newState) === rulesSignature(oldState)) {
    void updateToolbarIcon(newState);
    return;
  }
  void runSync();
});

// The popup holds a port open for as long as an edit is unsaved (see useSaveOnClose).
chrome.runtime.onConnect.addListener((port) => {
  let edit: UnsavedEdit | null = null;
  port.onMessage.addListener((message: UnsavedEdit | null) => {
    edit = message;
  });
  port.onDisconnect.addListener(() => {
    if (edit) void updateState(applyEdit(edit));
  });
});

import { useEffect, useRef } from 'react';
import { FiAlertTriangle, FiChevronDown, FiX } from 'react-icons/fi';
import type { HeaderRule, UrlPattern } from '../../types';
import { useDebouncedField } from '../hooks/useDebouncedField';
import { useSaveOnClose } from '../hooks/useSaveOnClose';
import { PatternEditor } from './PatternEditor';
import { SegmentedControl } from './SegmentedControl';

interface Props {
  rule: HeaderRule;
  error?: string;
  isNew: boolean;
  onUpdate: (patch: Partial<HeaderRule>) => void;
  onDelete: () => void;
  onAddPattern: (value?: string) => void;
  onUpdatePattern: (index: number, patch: Partial<UrlPattern>) => void;
  onDeletePattern: (index: number) => void;
}

const SENSITIVE_HEADER = /authorization|auth-|cookie|token|secret|api-?key/i;

/** What a started but unfinished rule still needs; the sync engine skips these silently. */
function getMissingPart(rule: HeaderRule): string | null {
  const needsValue = rule.operation !== 'remove';
  if (!rule.name) return needsValue && rule.value ? 'a header name' : null;
  if (needsValue && !rule.value) return 'a value';
  if (rule.scope === 'patterns' && rule.patterns?.length && rule.patterns.every((p) => !p.value)) {
    return 'a URL pattern';
  }
  return null;
}

export function RuleRow({
  rule,
  error,
  isNew,
  onUpdate,
  onDelete,
  onAddPattern,
  onUpdatePattern,
  onDeletePattern,
}: Props) {
  const rowRef = useRef<HTMLDivElement>(null);
  const name = useDebouncedField(rule.name, (v) => onUpdate({ name: v }));
  const value = useDebouncedField(rule.value ?? '', (v) => onUpdate({ value: v }));

  const missingPart = getMissingPart(rule);
  const leaksToAllSites =
    rule.scope === 'all' &&
    rule.target === 'request' &&
    rule.operation !== 'remove' &&
    SENSITIVE_HEADER.test(rule.name);

  const unsaved: Partial<HeaderRule> = {
    ...(name.local !== rule.name && { name: name.local }),
    ...(value.local !== (rule.value ?? '') && { value: value.local }),
  };
  useSaveOnClose(
    Object.keys(unsaved).length > 0 ? { type: 'rule', ruleId: rule.id, patch: unsaved } : null,
  );

  useEffect(() => {
    if (isNew) rowRef.current?.scrollIntoView({ block: 'nearest' });
  }, [isNew]);

  return (
    <div
      ref={rowRef}
      className={`rule-row ${rule.enabled ? '' : 'rule-row-disabled'} ${isNew ? 'rule-row-new' : ''}`}
    >
      <div className="rule-row-controls">
        <input
          type="checkbox"
          className="mini-switch"
          checked={rule.enabled}
          onChange={(e) => onUpdate({ enabled: e.target.checked })}
          aria-label="Enable this rule"
          title="Enable this rule"
        />
        <span className={`operation operation-${rule.operation}`}>
          <select
            className="operation-select"
            aria-label="Operation"
            value={rule.operation}
            onChange={(e) => onUpdate({ operation: e.target.value as HeaderRule['operation'] })}
          >
            <option value="set">Set</option>
            <option value="append">Append</option>
            <option value="remove">Remove</option>
          </select>
          <FiChevronDown className="select-chevron" />
        </span>
        <SegmentedControl
          name={`target-${rule.id}`}
          label="Header type"
          value={rule.target}
          options={[
            { value: 'request', label: 'Request' },
            { value: 'response', label: 'Response' },
          ]}
          onChange={(target) => onUpdate({ target })}
        />
        <button type="button" className="delete-btn" onClick={onDelete} title="Delete rule">
          <FiX />
        </button>
      </div>
      <div className="header-fields">
        <input
          className="header-name-input"
          placeholder="Header name"
          aria-label="Header name"
          spellCheck={false}
          // biome-ignore lint/a11y/noAutofocus: user just clicked "Add rule"; typing the name is the next step
          autoFocus={isNew}
          value={name.local}
          onChange={(e) => name.onChange(e.target.value)}
          onBlur={name.flush}
        />
        {rule.operation !== 'remove' && (
          <input
            className="header-value-input"
            placeholder="Value"
            aria-label="Header value"
            spellCheck={false}
            value={value.local}
            onChange={(e) => value.onChange(e.target.value)}
            onBlur={value.flush}
          />
        )}
      </div>
      {missingPart && <div className="rule-missing">Not applied yet: add {missingPart}.</div>}
      {error && (
        <div className="rule-error" role="alert">
          <FiAlertTriangle />
          <span>Not applied: {error}</span>
        </div>
      )}
      <SegmentedControl
        name={`scope-${rule.id}`}
        label="Applies to"
        value={rule.scope}
        options={[
          { value: 'all', label: 'All URLs' },
          { value: 'patterns', label: 'Patterns' },
        ]}
        onChange={(scope) => onUpdate({ scope })}
      />
      {leaksToAllSites && (
        <div className="rule-warning">
          <FiAlertTriangle />
          <span>Sent to every site. Choose Patterns to limit it.</span>
        </div>
      )}
      {rule.scope === 'patterns' && (
        <PatternEditor
          ruleId={rule.id}
          patterns={rule.patterns ?? []}
          onAdd={onAddPattern}
          onUpdate={onUpdatePattern}
          onDelete={onDeletePattern}
        />
      )}
    </div>
  );
}

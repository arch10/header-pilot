import { useEffect, useRef, useState } from 'react';
import { FiAlertTriangle, FiChevronDown, FiX } from 'react-icons/fi';
import type { HeaderRule, UrlPattern } from '../../types';
import { PatternEditor } from './PatternEditor';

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

function useDebouncedField(externalValue: string, commit: (value: string) => void, delay = 300) {
  const [local, setLocal] = useState(externalValue);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const commitRef = useRef(commit);
  commitRef.current = commit;

  useEffect(() => {
    setLocal(externalValue);
  }, [externalValue]);

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const onChange = (value: string) => {
    setLocal(value);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => commitRef.current(value), delay);
  };

  const flush = () => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    commitRef.current(local);
  };

  return { local, onChange, flush };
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
        <div className="scope-toggle">
          <label className={`scope-chip ${rule.scope === 'all' ? 'active' : ''}`}>
            <input
              type="radio"
              name={`scope-${rule.id}`}
              checked={rule.scope === 'all'}
              onChange={() => onUpdate({ scope: 'all' })}
            />
            All URLs
          </label>
          <label className={`scope-chip ${rule.scope === 'patterns' ? 'active' : ''}`}>
            <input
              type="radio"
              name={`scope-${rule.id}`}
              checked={rule.scope === 'patterns'}
              onChange={() => onUpdate({ scope: 'patterns' })}
            />
            Patterns
          </label>
        </div>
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
      {error && (
        <div className="rule-error" role="alert">
          <FiAlertTriangle />
          <span>Not applied: {error}</span>
        </div>
      )}
      {rule.scope === 'patterns' && (
        <PatternEditor
          patterns={rule.patterns ?? []}
          onAdd={onAddPattern}
          onUpdate={onUpdatePattern}
          onDelete={onDeletePattern}
        />
      )}
    </div>
  );
}

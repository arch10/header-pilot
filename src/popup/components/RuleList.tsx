import { FiInbox, FiPlus } from 'react-icons/fi';
import type { HeaderRule, UrlPattern } from '../../types';
import { RuleRow } from './RuleRow';

interface Props {
  rules: HeaderRule[];
  ruleErrors: Record<string, string>;
  onAddRule: () => void;
  onUpdateRule: (ruleId: string, patch: Partial<HeaderRule>) => void;
  onDeleteRule: (ruleId: string) => void;
  onAddPattern: (ruleId: string, value?: string) => void;
  onUpdatePattern: (ruleId: string, index: number, patch: Partial<UrlPattern>) => void;
  onDeletePattern: (ruleId: string, index: number) => void;
}

export function RuleList({
  rules,
  ruleErrors,
  onAddRule,
  onUpdateRule,
  onDeleteRule,
  onAddPattern,
  onUpdatePattern,
  onDeletePattern,
}: Props) {
  return (
    <div className="rule-list">
      {rules.length === 0 ? (
        <div className="empty-state">
          <FiInbox className="empty-state-icon" />
          <span>No rules yet — add one to get started</span>
        </div>
      ) : (
        rules.map((rule) => (
          <RuleRow
            key={rule.id}
            rule={rule}
            error={ruleErrors[rule.id]}
            onUpdate={(patch) => onUpdateRule(rule.id, patch)}
            onDelete={() => onDeleteRule(rule.id)}
            onAddPattern={(value) => onAddPattern(rule.id, value)}
            onUpdatePattern={(index, patch) => onUpdatePattern(rule.id, index, patch)}
            onDeletePattern={(index) => onDeletePattern(rule.id, index)}
          />
        ))
      )}
      <button type="button" className="add-rule-btn" onClick={onAddRule}>
        <FiPlus /> Add rule
      </button>
    </div>
  );
}

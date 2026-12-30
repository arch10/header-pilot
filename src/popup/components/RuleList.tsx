import type { HeaderRule, UrlPattern } from '../../types';
import { Logo } from './Logo';
import { RuleRow } from './RuleRow';

interface Props {
  rules: HeaderRule[];
  ruleErrors: Record<string, string>;
  newRuleId: string | null;
  onUpdateRule: (ruleId: string, patch: Partial<HeaderRule>) => void;
  onDeleteRule: (ruleId: string) => void;
  onAddPattern: (ruleId: string, value?: string) => void;
  onUpdatePattern: (ruleId: string, index: number, patch: Partial<UrlPattern>) => void;
  onDeletePattern: (ruleId: string, index: number) => void;
}

export function RuleList({
  rules,
  ruleErrors,
  newRuleId,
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
          <span className="launchpad" aria-hidden="true">
            <Logo />
          </span>
          <strong>Ready for takeoff</strong>
          <span>Add a rule and its header rides along with your next request.</span>
        </div>
      ) : (
        rules.map((rule) => (
          <RuleRow
            key={rule.id}
            rule={rule}
            isNew={rule.id === newRuleId}
            error={ruleErrors[rule.id]}
            onUpdate={(patch) => onUpdateRule(rule.id, patch)}
            onDelete={() => onDeleteRule(rule.id)}
            onAddPattern={(value) => onAddPattern(rule.id, value)}
            onUpdatePattern={(index, patch) => onUpdatePattern(rule.id, index, patch)}
            onDeletePattern={(index) => onDeletePattern(rule.id, index)}
          />
        ))
      )}
    </div>
  );
}

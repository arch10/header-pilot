import { useState } from 'react';
import { Logo } from './Logo';

interface Props {
  enabled: boolean;
  liveRuleCount: number;
  onToggle: () => void;
}

function statusText(enabled: boolean, liveRuleCount: number): string {
  if (!enabled) return 'Paused';
  if (liveRuleCount === 0) return 'Active, no rules live';
  return `${liveRuleCount} ${liveRuleCount === 1 ? 'rule' : 'rules'} live`;
}

export function GlobalSwitch({ enabled, liveRuleCount, onToggle }: Props) {
  const [launching, setLaunching] = useState(false);
  const status = statusText(enabled, liveRuleCount);

  return (
    <header className={`sky ${enabled ? 'sky-active' : 'sky-paused'}`}>
      <span className="sky-stars" aria-hidden="true" />
      <span
        className={`rocket-flight ${launching ? 'is-launching' : ''}`}
        onAnimationEnd={(e) => {
          // The flame's own animation events bubble through here too.
          if (e.target === e.currentTarget) setLaunching(false);
        }}
      >
        <span className="rocket">
          <span className="rocket-flame" aria-hidden="true" />
          <Logo />
        </span>
      </span>
      <div className="brand-text">
        <span className="brand-title">HeaderPilot</span>
        <span className="brand-status" role="status">
          <span key={status} className="brand-status-text">
            {status}
          </span>
        </span>
      </div>
      <label className="switch" title={enabled ? 'Pause all rules' : 'Turn rules on'}>
        <input
          type="checkbox"
          aria-label="Apply rules"
          checked={enabled}
          onChange={() => {
            setLaunching(!enabled);
            onToggle();
          }}
        />
        <span className="switch-track" />
      </label>
    </header>
  );
}

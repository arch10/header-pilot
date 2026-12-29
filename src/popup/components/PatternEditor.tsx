import { useEffect, useRef, useState } from 'react';
import { FiGlobe, FiPlus, FiX } from 'react-icons/fi';
import type { UrlPattern } from '../../types';
import { getCurrentTabPattern } from '../currentTab';
import { useSaveOnClose } from '../hooks/useSaveOnClose';

interface Props {
  ruleId: string;
  patterns: UrlPattern[];
  onAdd: (value?: string) => void;
  onUpdate: (index: number, patch: Partial<UrlPattern>) => void;
  onDelete: (index: number) => void;
}

/** Only drives a hint: these are legal in a URL filter too, so never switch modes on them. */
function looksLikeRegex(pattern: string): boolean {
  return /^\^|\\|\.[*+]/.test(pattern);
}

async function getRegexError(regex: string): Promise<string | null> {
  try {
    const result = await chrome.declarativeNetRequest.isRegexSupported({ regex });
    return result.isSupported ? null : (result.reason ?? 'Unsupported regex');
  } catch {
    return 'Failed to validate regex';
  }
}

export function PatternEditor({ ruleId, patterns, onAdd, onUpdate, onDelete }: Props) {
  const handleAddCurrentTab = async () => {
    const pattern = await getCurrentTabPattern();
    if (!pattern) {
      alert("Can't use this tab's URL as a pattern.");
      return;
    }
    onAdd(pattern);
  };

  return (
    <div className="pattern-editor">
      {patterns.length === 0 ? (
        <div className="pattern-empty">No patterns yet, so this rule won't match anything.</div>
      ) : (
        patterns.map((pattern, index) => (
          <PatternRow
            // biome-ignore lint/suspicious/noArrayIndexKey: patterns have no stable id in the data model
            key={index}
            ruleId={ruleId}
            index={index}
            pattern={pattern}
            onUpdate={(patch) => onUpdate(index, patch)}
            onDelete={() => onDelete(index)}
          />
        ))
      )}
      <div className="pattern-editor-actions">
        <button type="button" className="add-pattern-btn" onClick={() => onAdd()}>
          <FiPlus /> Add pattern
        </button>
        <button type="button" className="add-pattern-btn" onClick={handleAddCurrentTab}>
          <FiGlobe /> Use current tab
        </button>
      </div>
    </div>
  );
}

function PatternRow({
  ruleId,
  index,
  pattern,
  onUpdate,
  onDelete,
}: {
  ruleId: string;
  index: number;
  pattern: UrlPattern;
  onUpdate: (patch: Partial<UrlPattern>) => void;
  onDelete: () => void;
}) {
  const [local, setLocal] = useState(pattern.value);
  const [isRegex, setIsRegex] = useState(pattern.isRegex);
  const [error, setError] = useState<string | null>(null);
  const latestCommit = useRef(0);

  useEffect(() => {
    setLocal(pattern.value);
  }, [pattern.value]);

  useEffect(() => {
    setIsRegex(pattern.isRegex);
  }, [pattern.isRegex]);

  useEffect(() => {
    if (!isRegex || !local) {
      setError(null);
      return;
    }
    let cancelled = false;
    getRegexError(local).then((result) => {
      if (!cancelled) setError(result);
    });
    return () => {
      cancelled = true;
    };
  }, [local, isRegex]);

  // Saved on blur, not while typing: a half-typed "http" would match every site.
  useSaveOnClose(
    local === pattern.value && isRegex === pattern.isRegex
      ? null
      : { type: 'pattern', ruleId, index, patch: { value: local, isRegex } },
  );

  const commit = async (next: UrlPattern) => {
    // Clicking the toggle blurs the input first, so two commits can overlap; the
    // slower validation must not overwrite the newer choice.
    const commitId = ++latestCommit.current;
    if (next.isRegex && next.value) {
      // Block save on invalid RE2 patterns; the error stays visible until fixed.
      if (await getRegexError(next.value)) return;
      if (commitId !== latestCommit.current) return;
    }
    onUpdate(next);
  };

  return (
    <div className="pattern-row">
      <div className="pattern-row-fields">
        <input
          className="pattern-input"
          placeholder={isRegex ? 'e.g. ^https://api\\.example\\.com/' : 'e.g. *://*.example.com/*'}
          aria-label={isRegex ? 'URL regex' : 'URL filter'}
          spellCheck={false}
          value={local}
          onChange={(e) => setLocal(e.target.value)}
          onBlur={(e) => commit({ value: e.target.value, isRegex })}
        />
        <label
          className={`pattern-regex-toggle ${isRegex ? 'active' : ''}`}
          title="Treat this pattern as an RE2 regex"
        >
          <input
            type="checkbox"
            checked={isRegex}
            onChange={(e) => {
              setIsRegex(e.target.checked);
              commit({ value: local, isRegex: e.target.checked });
            }}
          />
          Regex
        </label>
        <button type="button" className="delete-btn" onClick={onDelete} title="Delete pattern">
          <FiX />
        </button>
      </div>
      {error && <div className="pattern-error">{error}</div>}
      {!isRegex && looksLikeRegex(local) && (
        <div className="pattern-hint">Writing a regex? Tick Regex to match it as one.</div>
      )}
    </div>
  );
}

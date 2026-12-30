import { useState } from 'react';
import { FiPlus } from 'react-icons/fi';
import type { AppState } from '../types';
import { ErrorBanner } from './components/ErrorBanner';
import { ExportImport } from './components/ExportImport';
import { GlobalSwitch } from './components/GlobalSwitch';
import { ProfileSelector } from './components/ProfileSelector';
import { RuleList } from './components/RuleList';
import { getCurrentTabPattern } from './currentTab';
import { useAppState } from './hooks/useAppState';
import * as ops from './stateOps';

interface AppProps {
  initialState: AppState;
}

export default function App({ initialState }: AppProps) {
  const { state, update } = useAppState(initialState);
  const [newRuleId, setNewRuleId] = useState<string | null>(null);
  const activeProfile = ops.getActiveProfile(state);

  const handleAddRule = async () => {
    const pattern = await getCurrentTabPattern();
    update((s) => {
      const added = ops.addRule(s, pattern);
      setNewRuleId(added.ruleId);
      return added.state;
    });
  };

  return (
    <div className="popup">
      <GlobalSwitch
        enabled={state.globalEnabled}
        liveRuleCount={Object.keys(state.dnrRuleMap).length}
        onToggle={() => update(ops.toggleGlobalEnabled)}
      />
      <main className="popup-scroll">
        <div className="popup-body" inert={!state.globalEnabled}>
          <ErrorBanner
            error={state.lastSyncError}
            onDismiss={() => update((s) => ({ ...s, lastSyncError: null }))}
          />
          <ProfileSelector
            profiles={state.profiles}
            activeProfileId={state.activeProfileId}
            onSwitch={(id) => update((s) => ops.switchProfile(s, id))}
            onAdd={() => update((s) => ops.addProfile(s).state)}
            onRename={(id, name) => update((s) => ops.renameProfile(s, id, name))}
            onDuplicate={(id) => update((s) => ops.duplicateProfile(s, id))}
            onDelete={(id) => update((s) => ops.deleteProfile(s, id))}
          />
          {activeProfile && (
            <RuleList
              rules={activeProfile.rules}
              ruleErrors={state.ruleErrors ?? {}}
              newRuleId={newRuleId}
              onUpdateRule={(ruleId, patch) => update((s) => ops.updateRule(s, ruleId, patch))}
              onDeleteRule={(ruleId) => update((s) => ops.deleteRule(s, ruleId))}
              onAddPattern={(ruleId, value) => update((s) => ops.addPattern(s, ruleId, value))}
              onUpdatePattern={(ruleId, index, patch) =>
                update((s) => ops.updatePattern(s, ruleId, index, patch))
              }
              onDeletePattern={(ruleId, index) =>
                update((s) => ops.deletePattern(s, ruleId, index))
              }
            />
          )}
        </div>
      </main>
      <footer className="dock" inert={!state.globalEnabled}>
        <button type="button" className="primary-btn" onClick={handleAddRule}>
          <FiPlus /> Add rule
        </button>
        <ExportImport
          profiles={state.profiles}
          onImport={(profiles) => update((s) => ops.importProfiles(s, profiles))}
        />
      </footer>
    </div>
  );
}

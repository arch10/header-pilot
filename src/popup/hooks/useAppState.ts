import { useCallback, useEffect, useState } from 'react';
import { subscribe, updateState } from '../../storage';
import type { AppState } from '../../types';

/**
 * Keeps the popup in sync with chrome.storage.local. The popup never keeps
 * state that can diverge from storage: every mutation goes through `update`,
 * and the UI re-renders from the resulting storage event. Callers pass
 * `initialState` (preloaded in main.tsx) so the first render already has final
 * content — no loading flash.
 */
export function useAppState(initialState: AppState) {
  const [state, setState] = useState<AppState>(initialState);

  useEffect(() => {
    const unsubscribe = subscribe((newState) => {
      setState(newState);
    });
    return unsubscribe;
  }, []);

  const update = useCallback((updater: (current: AppState) => AppState) => {
    void updateState(updater);
  }, []);

  return { state, update };
}

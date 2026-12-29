import { useEffect } from 'react';
import type { UnsavedEdit } from '../../messages';

/**
 * Clicking away from the popup cuts it off from extension APIs before blur or
 * pagehide fire, so nothing can be saved at that point. Instead, hand every
 * unsaved edit to the service worker up front; it stores the edit if the
 * connection drops without being withdrawn.
 */
export function useSaveOnClose(edit: UnsavedEdit | null) {
  const serialized = edit && JSON.stringify(edit);

  useEffect(() => {
    if (!serialized) return;
    let port: chrome.runtime.Port;
    const connect = () => {
      port = chrome.runtime.connect();
      port.postMessage(JSON.parse(serialized));
      // Chrome stops idle service workers, which forgets the edit.
      port.onDisconnect.addListener(connect);
    };
    connect();
    return () => {
      port.postMessage(null);
      port.disconnect();
    };
  }, [serialized]);
}

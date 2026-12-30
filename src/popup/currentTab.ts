/** A urlFilter covering the active tab's whole origin, or null for pages like chrome://. */
export async function getCurrentTabPattern(): Promise<string | null> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.url) return null;
  const { protocol, host } = new URL(tab.url);
  if (protocol !== 'http:' && protocol !== 'https:') return null;
  return `|${protocol}//${host}/*`;
}

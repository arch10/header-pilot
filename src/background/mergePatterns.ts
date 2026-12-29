import type { UrlPattern } from '../types';

/** Translates a urlFilter to the RE2 regex matching the same URLs. Doesn't support `||`. */
function urlFilterToRegex(filter: string): string {
  let body = filter;
  let prefix = '';
  let suffix = '';
  if (body.startsWith('|')) {
    prefix = '^';
    body = body.slice(1);
  }
  if (body.endsWith('|')) {
    suffix = '$';
    body = body.slice(0, -1);
  } else {
    body = body.replace(/\*+$/, '');
  }
  const regex = body
    .replace(/[.+?${}()|[\]\\]/g, '\\$&')
    .replace(/\*+/g, '.*')
    .replace(/\^/g, '([^\\w.%-]|$)');
  return prefix + regex + suffix;
}

/**
 * One regex matching any of the patterns, or null if that isn't possible: one is
 * invalid, or together they exceed Chrome's memory limit (often 4+ patterns).
 *
 * `||domain` filters are never merged. RE2 has no lookahead, so a regex can't tell
 * https://domain/ from https://domain@evil.com/ and would send the header to both.
 */
export async function mergePatterns(patterns: UrlPattern[]): Promise<string | null> {
  if (patterns.some((p) => !p.isRegex && p.value.startsWith('||'))) return null;

  const regex = patterns
    .map((p) => `(${p.isRegex ? p.value : urlFilterToRegex(p.value)})`)
    .join('|');
  const { isSupported } = await chrome.declarativeNetRequest.isRegexSupported({ regex });
  return isSupported ? regex : null;
}

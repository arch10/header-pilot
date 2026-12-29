import type { HeaderRule, UrlPattern } from './types';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isUrlPattern(value: unknown): value is UrlPattern {
  return isRecord(value) && typeof value.value === 'string' && typeof value.isRegex === 'boolean';
}

/**
 * Structural check only: whether Chrome accepts the header name, value, or
 * pattern is decided at sync time. `id` is ignored because imports get fresh ones.
 */
export function isHeaderRule(value: unknown): value is HeaderRule {
  return (
    isRecord(value) &&
    typeof value.enabled === 'boolean' &&
    (value.target === 'request' || value.target === 'response') &&
    (value.operation === 'set' || value.operation === 'append' || value.operation === 'remove') &&
    typeof value.name === 'string' &&
    (value.value === undefined || typeof value.value === 'string') &&
    (value.scope === 'all' || value.scope === 'patterns') &&
    (value.patterns === undefined ||
      (Array.isArray(value.patterns) && value.patterns.every(isUrlPattern)))
  );
}

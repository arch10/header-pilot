import type { HeaderRule, UrlPattern } from './types';

/** An edit the service worker stores if the popup closes before saving it itself. */
export type UnsavedEdit =
  | { type: 'rule'; ruleId: string; patch: Partial<HeaderRule> }
  | { type: 'pattern'; ruleId: string; index: number; patch: Partial<UrlPattern> };

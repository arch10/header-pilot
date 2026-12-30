# AGENTS.md

Guidance for AI coding agents working in this repo.

## What this is

HeaderPilot is a ModHeader-style Chrome extension (Manifest V3, Vite +
`@crxjs/vite-plugin` + React/TypeScript) that adds, removes, and modifies
request/response headers via `chrome.declarativeNetRequest`. Global on/off
switch, per-rule enable checkboxes, URL scoping (all URLs or RE2 regex),
and switchable profiles.

## Commands

```sh
npm install         # install deps
npm run dev          # vite dev build into dist/, with HMR for the popup
npm run build         # tsc -b && vite build -> dist/
npm run lint          # biome lint .
npm run format         # biome format --write .
npm run check          # biome check --write . (lint + format + import sort)
npm test               # build, then run the Playwright tests in tests/
```

Always run `npm test` and `npm run lint` (or `npm run check`) before
considering a change done. Add or update a test for any behavior change.

Load `dist/` as an unpacked extension via `chrome://extensions` (Developer
mode) to actually exercise a change.

## Architecture

- **State**: `chrome.storage.local`, single `appState` key, is the *only*
  source of truth. Shape is defined in `src/types.ts`; `src/storage.ts`
  provides `getState`/`updateState`/`subscribe`. Always write through
  `updateState`: it holds a Web Lock shared by the popup and the service
  worker, without which they silently overwrite each other's edits. Never keep
  state in module-level variables in the background service worker — MV3
  service workers are ephemeral and get killed/restarted between events, so
  every handler must re-read storage fresh.
- **Header engine** (`src/background/syncRules.ts` + `index.ts`): computes
  the effective enabled rules from the active profile and does a full
  remove-and-readd of `declarativeNetRequest` dynamic rules on every
  storage change. This is intentional (not a diff) — simplicity over
  micro-optimizing rule churn. `dnrRuleMap`/`nextDnrRuleId` in `AppState`
  track which DNR rule IDs belong to which app-level rule, persisted so
  cleanup survives worker restarts.
  - The background's `storage.onChanged` listener compares an old/new
    "rules signature" (globalEnabled + activeProfileId + profiles) to
    avoid re-syncing when only `dnrRuleMap`/`nextDnrRuleId`/`lastSyncError`/
    `ruleErrors` changed (i.e. its own write echoing back). Don't remove this
    guard without understanding it — removing it reintroduces an infinite
    resync loop.
  - Chrome rejects a whole DNR update if one rule is invalid. `applyRules`
    then re-adds rules one at a time so the valid ones still apply, and
    records the rejects in `ruleErrors` (shown on the rule's row).
    `lastSyncError` is only for failures not tied to a rule.
  - Syncs run through a promise queue in `index.ts`: overlapping syncs would
    allocate the same DNR IDs. It only orders in-flight work; it isn't state.
  - Patterns/rules with an empty name or value are filtered out before building
    DNR rules rather than synced and left to error. `getMissingPart` in
    `RuleRow.tsx` tells the user what is missing; keep the two in step.
  - An `append` rule with several patterns is merged into one regex
    (`mergePatterns.ts`) so overlapping patterns don't append twice. Chrome's
    regex memory limit caps this at a few patterns, and `||domain` filters
    can't be translated safely; those fall back to one DNR rule per pattern.
- **Popup** (`src/popup/`): React UI that reads/writes `chrome.storage.local`
  directly through `useAppState()` (`src/popup/hooks/useAppState.ts`) and
  pure state-transform helpers in `src/popup/stateOps.ts`. The popup never
  calls the DNR API directly, except `chrome.declarativeNetRequest.isRegexSupported`
  for inline regex validation before save. Only the *active* profile's
  rules are ever applied — editing an inactive profile must have zero
  network effect.
  Whether a pattern is a regex is the user's explicit choice (`isRegex`);
  never infer it from the text, since `?` and `+` are normal in URLs.
  Imported data must pass `isHeaderRule` (`src/validation.ts`).
  - Clicking away from the popup cuts it off from extension APIs before `blur`
    or `pagehide` fire, so saving on close is impossible from the popup.
    `useSaveOnClose` hands unsaved edits to the service worker over a port
    instead. Any new text field needs it. Test it with `editInToolbarPopup`:
    a popup page opened in a tab does not behave the same way.
  - Patterns are saved on blur, never while typing: a half-typed `http` matches
    every site and would leak the header.
  - New rules are limited to the current tab's site, not all URLs.
- **Styling**: single `src/popup/popup.css`, CSS custom properties for
  theming (light via `:root`, dark via `@media (prefers-color-scheme: dark)`).
  Solid blue accent (no gradients). The playfulness lives in the header (the
  "sky": the rocket flies while active, parks upright when paused, launches
  when switched on); keep rule cards calm and compact. Operations are
  color-coded: set blue, append green, remove orange.
  - All `@keyframes` animations are gated behind
    `@media (prefers-reduced-motion: no-preference)`; small button
    press-scale feedback is not gated (considered non-disorienting).
  - The header and the bottom dock (Add rule, export/import) stay put while
    `.popup-scroll` scrolls. When paused, body and dock are `inert`.
  - The header's "N rules live" count comes from `dnrRuleMap`, so it reports
    what Chrome accepted, not what is ticked.

## Conventions

- Formatting/linting is Biome (`biome.json`), not ESLint/Prettier/oxlint.
  2-space indent, single quotes, semicolons, organize-imports on save.
- No comments explaining *what* code does; only for non-obvious *why*
  (see existing files for the level of terseness expected).
- Icons: `react-icons` (mainly `react-icons/fi`; the logo uses
  `react-icons/fa`'s `FaRocket`). Don't introduce a second icon library.
- Tests use `@playwright/test`. Don't add another testing framework, ESLint,
  Prettier, or a state-management library unless explicitly asked.

## Verifying changes

`npm test` loads the built extension into a real Chromium and asserts on what
a local HTTP server receives and what page JavaScript sees. Use the `ext`
fixture in `tests/fixtures.ts`; `setRules` waits for the sync to finish, so
prefer it and `expect.poll` over fixed sleeps. Checking
`chrome.declarativeNetRequest.getDynamicRules()` alone is not proof that a
rule reaches real requests.

An intermittent failure is more likely a race in the extension than a flaky
test. Reproduce it with `npx playwright test -g "<name>" --repeat-each=20`
before touching the test.

For UI changes, also look at the popup in both light and dark color schemes
(`colorScheme` in Playwright) and check it for console errors.

Clean up any scratch scripts/screenshots/`dist/` before committing.

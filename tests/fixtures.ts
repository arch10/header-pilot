import { readFile } from 'node:fs/promises';
import { createServer, type RequestListener } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { test as base, chromium, expect, type Page, type Worker } from '@playwright/test';
import type { AppState, HeaderRule } from '../src/types';

const DIST = path.resolve(import.meta.dirname, '../dist');

let ruleCount = 0;

export function rule(overrides: Partial<HeaderRule> = {}): HeaderRule {
  return {
    id: `rule-${ruleCount++}`,
    enabled: true,
    target: 'request',
    operation: 'set',
    name: 'x-test',
    value: 'on',
    scope: 'all',
    ...overrides,
  };
}

export function scopedTo(value: string, isRegex = false): Partial<HeaderRule> {
  return { scope: 'patterns', patterns: [{ value, isRegex }] };
}

/** Request headers come back as the JSON body, so tests see what really hit the network. */
const echo: RequestListener = (req, res) => {
  if (req.url?.startsWith('/csp')) {
    res.setHeader('content-type', 'text/html');
    res.setHeader('content-security-policy', "script-src 'none'");
    res.end('<title>blocked</title><script>document.title = "script ran"</script>');
    return;
  }
  res.setHeader('content-type', 'application/json');
  res.setHeader('x-from-server', 'original');
  res.end(JSON.stringify(req.headers));
};

export class Extension {
  readonly popup: Page;
  readonly site: Page;
  readonly origin: string;
  readonly worker: Worker;
  private readonly profileDir: string;

  constructor(worker: Worker, popup: Page, site: Page, origin: string, profileDir: string) {
    this.worker = worker;
    this.profileDir = profileDir;
    this.popup = popup;
    this.site = site;
    this.origin = origin;
  }

  getState(): Promise<AppState> {
    return this.worker.evaluate(
      async () => (await chrome.storage.local.get('appState')).appState as AppState,
    );
  }

  liveRuleCount(): Promise<number> {
    return this.worker.evaluate(
      async () => (await chrome.declarativeNetRequest.getDynamicRules()).length,
    );
  }

  /**
   * Replaces the active profile's rules and waits for the service worker to sync them.
   * Takes the same lock as `updateState`, like every write in the extension.
   */
  async setRules(rules: unknown[]): Promise<void> {
    await this.worker.evaluate(
      (rules) =>
        navigator.locks.request('appState', async () => {
          const state = (await chrome.storage.local.get('appState')).appState as AppState;
          const id = crypto.randomUUID();
          state.profiles = [{ id, name: 'Test', rules: rules as HeaderRule[] }];
          state.activeProfileId = id;
          state.globalEnabled = true;
          // Every sync writes ruleErrors, so its return marks this sync as finished.
          delete state.ruleErrors;
          await chrome.storage.local.set({ appState: state });
        }),
      rules,
    );
    await expect.poll(async () => (await this.getState()).ruleErrors).toBeDefined();
  }

  /** Writes several states without waiting, so their syncs overlap. */
  async burst(values: string[]): Promise<void> {
    await this.worker.evaluate(
      (values) =>
        navigator.locks.request('appState', async () => {
          const state = (await chrome.storage.local.get('appState')).appState as AppState;
          const [first] = state.profiles[0].rules;
          for (const value of values) {
            state.profiles[0].rules = [{ ...first, value }];
            await chrome.storage.local.set({ appState: state });
          }
        }),
      values,
    );
  }

  async openPopup(): Promise<void> {
    await this.popup.goto(`chrome-extension://${new URL(this.worker.url()).host}/index.html`);
  }

  /**
   * Opens the actual toolbar popup, runs `edit` in it, then switches tab to
   * close it at once. Clicking the page would also close it, but only if the
   * browser window has OS focus, which CI runners don't guarantee.
   *
   * Playwright doesn't list extension popups, but a second CDP connection does.
   */
  async editInToolbarPopup(edit: (popup: Page) => Promise<void>): Promise<void> {
    await this.site.bringToFront();
    await this.worker.evaluate(() => chrome.action.openPopup());
    const [port] = (await readFile(`${this.profileDir}/DevToolsActivePort`, 'utf8')).split('\n');
    const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
    const popupUrl = await this.worker.evaluate(() => chrome.runtime.getURL('index.html'));
    const popup = browser
      .contexts()
      .flatMap((c) => c.pages())
      .find((p) => p.url() === popupUrl);
    if (!popup) throw new Error('The toolbar popup did not open');
    await edit(popup);
    await this.popup.bringToFront();
    await expect
      .poll(() =>
        this.worker.evaluate(
          async () =>
            (await chrome.runtime.getContexts({ contextTypes: ['POPUP' as never] })).length,
        ),
      )
      .toBe(0);
    await browser.close();
  }

  /** Loads a path (or full URL) and returns the request headers the server received. */
  async requestHeaders(pathname = '/'): Promise<Record<string, string | undefined>> {
    const response = await this.site.goto(new URL(pathname, this.origin).href);
    return response?.json();
  }

  async requestHeader(name: string, pathname?: string): Promise<string | undefined> {
    return (await this.requestHeaders(pathname))[name];
  }

  /** The same server under a different host name. */
  get otherOrigin(): string {
    return this.origin.replace('localhost', '127.0.0.1');
  }

  /** Response headers as page JavaScript sees them. */
  async responseHeaders(): Promise<Record<string, string | undefined>> {
    await this.site.goto(this.origin);
    return this.site.evaluate(async () => Object.fromEntries((await fetch('/')).headers));
  }
}

export const test = base.extend<{ ext: Extension }>({
  // biome-ignore lint/correctness/noEmptyPattern: Playwright requires a destructured first argument
  ext: async ({}, use, testInfo) => {
    const server = createServer(echo);
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const profileDir = testInfo.outputPath('profile');
    const context = await chromium.launchPersistentContext(profileDir, {
      channel: 'chromium',
      viewport: { width: 380, height: 580 },
      args: [
        `--disable-extensions-except=${DIST}`,
        `--load-extension=${DIST}`,
        '--remote-debugging-port=0',
      ],
    });
    const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
    const popup = await context.newPage();
    const site = await context.newPage();
    const { port } = server.address() as AddressInfo;
    const ext = new Extension(worker, popup, site, `http://localhost:${port}`, profileDir);
    // onInstalled seeds the state and then syncs; tests must not race it.
    await expect.poll(async () => (await ext.getState())?.ruleErrors).toBeDefined();

    await use(ext);

    await context.close();
    server.close();
  },
});

export { expect };

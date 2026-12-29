import { expect, rule, scopedTo, test } from './fixtures';

test('creates a rule from scratch', async ({ ext }) => {
  await ext.openPopup();
  await ext.popup.getByRole('button', { name: 'Add rule' }).click();
  await expect(ext.popup.getByLabel('Header name')).toBeFocused();
  await ext.popup.keyboard.type('X-Typed');
  await ext.popup.keyboard.press('Tab');
  await ext.popup.keyboard.type('hello');

  await expect(ext.popup.getByRole('status')).toHaveText('1 rule live');
  expect(await ext.requestHeader('x-typed')).toBe('hello');
});

test('switches a rule between request and response', async ({ ext }) => {
  await ext.setRules([rule()]);
  await ext.openPopup();
  await ext.popup.getByText('Response', { exact: true }).click();
  await expect.poll(async () => (await ext.responseHeaders())['x-test']).toBe('on');
  expect(await ext.requestHeader('x-test')).toBeUndefined();

  await ext.popup.getByText('Request', { exact: true }).click();
  await expect.poll(() => ext.requestHeader('x-test')).toBe('on');
  expect((await ext.responseHeaders())['x-test']).toBeUndefined();
});

test('keeps every edit made while the background is syncing', async ({ ext }) => {
  await ext.setRules(Array.from({ length: 12 }, (_, i) => rule({ name: `x-${i}` })));
  await ext.openPopup();
  // Each click triggers a sync, so later clicks land while earlier ones are being applied.
  await ext.popup.evaluate(async () => {
    for (const box of document.querySelectorAll<HTMLInputElement>('.mini-switch')) {
      box.click();
      await new Promise((resolve) => setTimeout(resolve, 7));
    }
  });
  await expect.poll(() => ext.liveRuleCount()).toBe(0);
  expect((await ext.getState()).profiles[0].rules.filter((r) => r.enabled)).toEqual([]);
});

test('pausing stops every rule and locks editing', async ({ ext }) => {
  await ext.setRules([rule(), rule({ target: 'response', name: 'x-res' })]);
  await ext.openPopup();
  const power = ext.popup.locator('.switch');

  await power.click();
  await expect(ext.popup.getByRole('status')).toHaveText('Paused');
  await expect.poll(() => ext.liveRuleCount()).toBe(0);
  expect(await ext.requestHeader('x-test')).toBeUndefined();
  await expect(ext.popup.locator('.dock')).toHaveAttribute('inert');

  await power.click();
  await expect(ext.popup.getByRole('status')).toHaveText('2 rules live');
  expect(await ext.requestHeader('x-test')).toBe('on');
});

test('shows a rejection on the offending rule and clears it once fixed', async ({ ext }) => {
  await ext.setRules([rule(), rule({ name: 'bad name' })]);
  await ext.openPopup();
  const [good, bad] = await ext.popup.locator('.rule-row').all();
  await expect(bad.getByRole('alert')).toContainText('valid header name');
  await expect(good.getByRole('alert')).toHaveCount(0);

  await bad.getByLabel('Header name').fill('x-fixed');
  await expect(bad.getByRole('alert')).toHaveCount(0);
  expect(await ext.requestHeader('x-fixed')).toBe('on');
});

test('treats a pattern as a regex only when Regex is ticked', async ({ ext }) => {
  await ext.setRules([rule(scopedTo(''))]);
  await ext.openPopup();
  const savedPattern = async () => (await ext.getState()).profiles[0].rules[0].patterns?.[0];
  const url = `${ext.origin}/search?q=1`;

  await ext.popup.getByLabel('URL filter').fill(url);
  await ext.popup.getByLabel('URL filter').blur();
  await expect.poll(savedPattern).toEqual({ value: url, isRegex: false });

  const regex = `^${ext.origin}/(a|b)$`;
  await ext.popup.getByLabel('URL filter').fill(regex);
  await expect(ext.popup.getByText('Writing a regex?')).toBeVisible();
  // Clicking straight from the input also blurs it, which must not win over the toggle.
  await ext.popup.getByText('Regex', { exact: true }).click();
  await expect.poll(savedPattern).toEqual({ value: regex, isRegex: true });
  await expect.poll(() => ext.requestHeader('x-test', '/a')).toBe('on');
});

test('does not save an unsupported regex', async ({ ext }) => {
  await ext.setRules([rule(scopedTo('^http://ok', true))]);
  await ext.openPopup();
  await ext.popup.getByLabel('URL regex').fill('(?!nope)');
  await ext.popup.getByLabel('URL regex').blur();
  await expect(ext.popup.locator('.pattern-error')).toBeVisible();
  expect((await ext.getState()).profiles[0].rules[0].patterns?.[0].value).toBe('^http://ok');
});

test('offers a repair when saved rules are damaged', async ({ ext }) => {
  await ext.setRules([rule({ value: 'keep' }), { ...rule(), scope: 'patterns', patterns: 'oops' }]);
  await ext.openPopup();
  await ext.popup.getByRole('button', { name: 'Repair and reload' }).click();
  await expect(ext.popup.locator('.rule-row')).toHaveCount(1);
  await expect(ext.popup.getByLabel('Header value')).toHaveValue('keep');
});

test('limits a new rule to the site in the current tab', async ({ ext }) => {
  await ext.openPopup();
  await ext.site.goto(ext.origin);
  await ext.site.bringToFront();
  await ext.popup.getByRole('button', { name: 'Add rule' }).dispatchEvent('click');
  await expect(ext.popup.getByLabel('URL filter')).toHaveValue(`|${ext.origin}/*`);

  await ext.popup.getByLabel('Header name').fill('x-new');
  await ext.popup.getByLabel('Header value').fill('1');
  await expect.poll(() => ext.requestHeader('x-new')).toBe('1');
  expect(await ext.requestHeader('x-new', ext.otherOrigin)).toBeUndefined();
});

test('warns when a sensitive header goes to every site', async ({ ext }) => {
  await ext.setRules([
    rule({ name: 'Authorization' }),
    rule({ name: 'Authorization', ...scopedTo('localhost') }),
    rule({ name: 'Cookie', operation: 'remove' }),
    rule({ name: 'x-debug' }),
  ]);
  await ext.openPopup();
  const warning = ext.popup.getByText('Sent to every site');
  await expect(warning).toHaveCount(1);
  await ext.popup.locator('.rule-row').first().getByText('Patterns', { exact: true }).click();
  await expect(warning).toHaveCount(0);
});

test('says what an unfinished rule is missing', async ({ ext }) => {
  await ext.setRules([
    rule({ value: '' }),
    rule({ name: '' }),
    rule(scopedTo('')),
    rule({ operation: 'remove', value: '' }),
  ]);
  await ext.openPopup();
  await expect(ext.popup.locator('.rule-missing')).toHaveText([
    'Not applied yet: add a value.',
    'Not applied yet: add a header name.',
    'Not applied yet: add a URL pattern.',
  ]);
});

test.describe('closing the toolbar popup mid-edit', () => {
  test('keeps a value typed just before', async ({ ext }) => {
    await ext.setRules([rule({ value: 'old' })]);
    await ext.editInToolbarPopup((popup) => popup.getByLabel('Header value').fill('new-token'));
    await expect.poll(() => ext.requestHeader('x-test')).toBe('new-token');
  });

  test('keeps a pattern that never lost focus', async ({ ext }) => {
    await ext.setRules([rule(scopedTo(''))]);
    await ext.editInToolbarPopup((popup) => popup.getByLabel('URL filter').fill('localhost'));
    await expect.poll(() => ext.requestHeader('x-test')).toBe('on');
  });

  test('changes nothing when nothing was edited', async ({ ext }) => {
    await ext.setRules([rule()]);
    const before = await ext.getState();
    await ext.editInToolbarPopup((popup) => popup.getByLabel('Header value').focus());
    expect(await ext.getState()).toEqual(before);
  });
});

test('is invisible to websites', async ({ ext }) => {
  await ext.site.goto(ext.origin);
  const icon = await ext.worker.evaluate(async () => {
    const url = chrome.runtime.getURL('icons/icon-16-disabled.png');
    return { url, exists: (await fetch(url)).ok };
  });
  expect(icon.exists).toBe(true);
  const visible = await ext.site.evaluate(
    (url) =>
      fetch(url).then(
        () => true,
        () => false,
      ),
    icon.url,
  );
  expect(visible).toBe(false);
});

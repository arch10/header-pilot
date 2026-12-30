import { expect, rule, scopedTo, test } from './fixtures';

test('sets, appends and removes request headers', async ({ ext }) => {
  await ext.setRules([
    rule({ name: 'x-set', value: 'one' }),
    rule({ name: 'x-forwarded-for', operation: 'append', value: '10.0.0.1' }),
    rule({ name: 'accept-language', operation: 'remove', value: undefined }),
  ]);
  const headers = await ext.requestHeaders();
  expect(headers['x-set']).toBe('one');
  expect(headers['x-forwarded-for']).toBe('10.0.0.1');
  expect(headers['accept-language']).toBeUndefined();
});

test('skips half-filled rules without reporting an error', async ({ ext }) => {
  await ext.setRules([rule(), rule({ name: '' }), rule({ name: 'x-empty', value: '' })]);
  expect(await ext.requestHeader('x-test')).toBe('on');
  expect(await ext.getState()).toMatchObject({ ruleErrors: {}, lastSyncError: null });
});

test('applies valid rules around rejected ones', async ({ ext }) => {
  const badName = rule({ name: 'bad name' });
  const badAppend = rule({ name: 'x-custom', operation: 'append' });
  await ext.setRules([rule({ name: 'x-a' }), badName, badAppend, rule({ name: 'x-b' })]);

  expect(await ext.requestHeaders()).toMatchObject({ 'x-a': 'on', 'x-b': 'on' });
  const { ruleErrors } = await ext.getState();
  expect(Object.keys(ruleErrors ?? {}).sort()).toEqual([badName.id, badAppend.id].sort());
});

test('stops sending a disabled rule even while another is rejected', async ({ ext }) => {
  const good = rule();
  const bad = rule({ name: 'bad name' });
  await ext.setRules([good, bad]);
  expect(await ext.requestHeader('x-test')).toBe('on');

  await ext.setRules([{ ...good, enabled: false }, bad]);
  expect(await ext.requestHeader('x-test')).toBeUndefined();
});

test('keeps the valid patterns of a rule that also has a bad one', async ({ ext }) => {
  const mixed = rule({
    scope: 'patterns',
    patterns: [
      { value: 'localhost', isRegex: false },
      { value: '(?!lookahead)', isRegex: true },
    ],
  });
  await ext.setRules([mixed]);
  expect(await ext.requestHeader('x-test')).toBe('on');
  expect((await ext.getState()).ruleErrors).toHaveProperty(mixed.id);
});

test('matches URL filters literally, including "?"', async ({ ext }) => {
  await ext.setRules([rule(scopedTo(`${ext.origin}/search?q=1`))]);
  expect(await ext.requestHeader('x-test', '/search?q=1')).toBe('on');
  expect(await ext.requestHeader('x-test', '/other')).toBeUndefined();
});

test('matches regex patterns', async ({ ext }) => {
  await ext.setRules([rule(scopedTo(`^${ext.origin}/(a|b)$`, true))]);
  expect(await ext.requestHeader('x-test', '/b')).toBe('on');
  expect(await ext.requestHeader('x-test', '/c')).toBeUndefined();
});

test.describe('appending with several patterns', () => {
  const append = (values: [string, boolean][]) =>
    rule({
      name: 'x-forwarded-for',
      operation: 'append',
      value: '10.0.0.1',
      scope: 'patterns',
      patterns: values.map(([value, isRegex]) => ({ value, isRegex })),
    });

  test('appends once when they overlap', async ({ ext }) => {
    await ext.setRules([
      append([
        [`|${ext.origin}/*`, false],
        ['localhost', false],
        ['/api/.+', true],
      ]),
    ]);
    expect(await ext.requestHeader('x-forwarded-for', '/api/users')).toBe('10.0.0.1');
    expect(await ext.requestHeader('x-forwarded-for', ext.otherOrigin)).toBeUndefined();
  });

  test('does not reach a lookalike URL for another host', async ({ ext }) => {
    await ext.setRules([
      append([
        ['||localhost^', false],
        ['||example.com^', false],
      ]),
    ]);
    expect(await ext.requestHeader('x-forwarded-for')).toBe('10.0.0.1');
    const lookalike = ext.otherOrigin.replace('http://', 'http://localhost@');
    expect(await ext.requestHeader('x-forwarded-for', lookalike)).toBeUndefined();
  });

  test('still applies when there are too many to merge', async ({ ext }) => {
    const others = Array.from(
      { length: 8 },
      (_, i) => [`|https://service-${i}.internal.example.com/*`, false] as [string, boolean],
    );
    await ext.setRules([append([...others, ['localhost', false]])]);
    expect(await ext.requestHeader('x-forwarded-for')).toBe('10.0.0.1');
    expect((await ext.getState()).ruleErrors).toEqual({});
  });
});

test('ignores a damaged stored rule instead of blocking the sync', async ({ ext }) => {
  await ext.setRules([
    rule(),
    { ...rule({ name: 'x-broken' }), ...scopedTo(''), patterns: 'oops' },
  ]);
  expect(await ext.requestHeader('x-test')).toBe('on');
});

test('overlapping syncs settle on the newest state', async ({ ext }) => {
  await ext.setRules([rule({ value: 'start' })]);
  for (let round = 0; round < 5; round++) {
    await ext.burst(['a', 'b', 'c', 'd', 'e'].map((v) => `${round}${v}`));
    await expect.poll(() => ext.requestHeader('x-test')).toBe(`${round}e`);
    expect(await ext.getState()).toMatchObject({ ruleErrors: {}, lastSyncError: null });
    expect(await ext.liveRuleCount()).toBe(1);
  }
});

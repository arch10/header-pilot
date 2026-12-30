import { readFile } from 'node:fs/promises';
import { type Extension, expect, rule, scopedTo, test } from './fixtures';

function chooseFile(ext: Extension, content: string) {
  return ext.popup.locator('input[type=file]').setInputFiles({
    name: 'profiles.json',
    mimeType: 'application/json',
    buffer: Buffer.from(content),
  });
}

const damagedRules: Record<string, unknown> = {
  'patterns that are not a list': { ...rule(), scope: 'patterns', patterns: 'oops' },
  'a null pattern': { ...rule(), scope: 'patterns', patterns: [null] },
  'a null rule': null,
  'a missing name': { ...rule(), name: undefined },
  'an unknown operation': { ...rule(), operation: 'zap' },
  'an unknown target': { ...rule(), target: 'sideways' },
  'a non-text value': { ...rule(), value: 5 },
};

test('rejects damaged files without changing anything', async ({ ext }) => {
  await ext.setRules([rule({ value: 'keep' })]);
  await ext.openPopup();
  const contents = {
    'broken JSON': '{',
    'a newer schema': JSON.stringify({ schemaVersion: 999, profiles: [] }),
    ...Object.fromEntries(
      Object.entries(damagedRules).map(([name, bad]) => [
        name,
        JSON.stringify([{ id: 'x', name: 'Bad', rules: [rule(), bad] }]),
      ]),
    ),
  };
  for (const [name, content] of Object.entries(contents)) {
    await test.step(name, async () => {
      const dialog = ext.popup.waitForEvent('dialog').then(async (d) => {
        await d.accept();
        return d.message();
      });
      await chooseFile(ext, content);
      expect(await dialog).toContain('Could not import');
      expect((await ext.getState()).profiles).toHaveLength(1);
      await expect(ext.popup.getByLabel('Header value')).toHaveValue('keep');
    });
  }
});

test('round-trips profiles through export and import', async ({ ext }) => {
  const rules = [
    rule({ name: 'x-req', ...scopedTo('localhost') }),
    rule({ name: 'x-res', target: 'response' }),
    rule({ name: 'accept-language', operation: 'remove' }),
  ];
  await ext.setRules(rules);
  await ext.openPopup();
  const download = ext.popup.waitForEvent('download');
  await ext.popup.getByRole('button', { name: 'Export' }).click();
  const file = await readFile(await (await download).path(), 'utf8');

  await chooseFile(ext, file);
  await expect.poll(async () => (await ext.getState()).profiles.length).toBe(2);
  const { profiles, activeProfileId } = await ext.getState();
  expect(activeProfileId).toBe(profiles[1].id);
  const withoutIds = (list: typeof rules) => list.map(({ id: _id, ...rest }) => rest);
  expect(withoutIds(profiles[1].rules)).toEqual(withoutIds(rules));
  await expect.poll(() => ext.requestHeader('x-req')).toBe('on');
});

test('imports the older bare-list format', async ({ ext }) => {
  await ext.openPopup();
  await chooseFile(ext, JSON.stringify([{ id: 'x', name: 'Old export', rules: [rule()] }]));
  await expect(ext.popup.getByLabel('Profile', { exact: true })).toContainText('Old export');
  await expect.poll(() => ext.requestHeader('x-test')).toBe('on');
});

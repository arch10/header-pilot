import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, rule, test } from './fixtures';

test('sets, appends and removes response headers', async ({ ext }) => {
  expect(await ext.responseHeaders()).toMatchObject({ 'x-from-server': 'original' });

  await ext.setRules([
    rule({ target: 'response', name: 'x-set', value: 'one' }),
    // Custom names can't be appended to requests, but can be to responses.
    rule({ target: 'response', name: 'x-from-server', operation: 'append', value: 'extra' }),
    rule({ target: 'response', name: 'date', operation: 'remove', value: undefined }),
  ]);
  const headers = await ext.responseHeaders();
  expect(headers['x-set']).toBe('one');
  expect(headers['x-from-server']).toBe('original, extra');
  expect(headers.date).toBeUndefined();
});

test('keeps request and response rules apart', async ({ ext }) => {
  await ext.setRules([
    rule({ target: 'request', name: 'x-req' }),
    rule({ target: 'response', name: 'x-res' }),
  ]);
  const sent = await ext.requestHeaders();
  const received = await ext.responseHeaders();
  expect([sent['x-req'], sent['x-res']]).toEqual(['on', undefined]);
  expect([received['x-req'], received['x-res']]).toEqual([undefined, 'on']);
});

test('can unblock a cross-origin fetch with a CORS header', async ({ ext }) => {
  const api = createServer((_req, res) => res.end('secret sauce'));
  await new Promise<void>((resolve) => api.listen(0, resolve));
  const url = `http://localhost:${(api.address() as AddressInfo).port}/`;
  const crossOriginFetch = async () => {
    await ext.site.goto(ext.origin);
    return ext.site.evaluate(
      (url) =>
        fetch(url).then(
          (r) => r.text(),
          () => 'blocked',
        ),
      url,
    );
  };

  expect(await crossOriginFetch()).toBe('blocked');
  await ext.setRules([
    rule({ target: 'response', name: 'Access-Control-Allow-Origin', value: '*' }),
  ]);
  expect(await crossOriginFetch()).toBe('secret sauce');
  api.close();
});

test('can lift a content security policy', async ({ ext }) => {
  await ext.site.goto(`${ext.origin}/csp`);
  await expect(ext.site).toHaveTitle('blocked');

  await ext.setRules([
    rule({ target: 'response', name: 'Content-Security-Policy', operation: 'remove' }),
  ]);
  await ext.site.goto(`${ext.origin}/csp`);
  await expect(ext.site).toHaveTitle('script ran');
});

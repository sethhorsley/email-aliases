import { afterEach, expect, test, vi } from 'vitest';
import { createForwardEmailClient, toAlias } from './forwardemail';

type Reply = { body: unknown; status?: number; headers?: Record<string, string> };

function mockFetch(route: (method: string, url: URL, body: any) => Reply) {
  const calls: { method: string; path: string; body: any; auth: string }[] = [];
  vi.stubGlobal('fetch', async (input: string, init: RequestInit) => {
    const url = new URL(input);
    const body = init.body ? JSON.parse(init.body as string) : undefined;
    calls.push({ method: init.method!, path: url.pathname, body, auth: (init.headers as Record<string, string>).Authorization! });
    const r = route(init.method!, url, body);
    return Response.json(r.body, { status: r.status ?? 200, headers: r.headers });
  });
  return calls;
}

const domain = { id: 'd1', name: 'mine.com' };
const alias = (id: string, name = id) => ({
  id, name, domain, description: 'Shop', labels: ['work'], is_enabled: true, created_at: '2026-12-01T00:00:00.000Z',
});

afterEach(() => vi.unstubAllGlobals());

test('list reads every page of every paid domain and skips catch-all and regex aliases', async () => {
  const calls = mockFetch((_, url) => {
    if (url.pathname === '/v1/domains') return { body: [{ ...domain, plan: 'team' }, { id: 'd2', name: 'free.com', plan: 'free' }] };
    return url.searchParams.get('page') === '1'
      ? { body: [alias('a'), alias('b', '*')], headers: { 'X-Page-Count': '2' } }
      : { body: [alias('c'), alias('d', '/^x/')], headers: { 'X-Page-Count': '2' } };
  });
  const list = await createForwardEmailClient('key').list();

  expect(list.map((a) => a.id)).toEqual(['a', 'c']);
  expect(calls.some((c) => c.path.includes('d2'))).toBe(false);
  expect(calls[0]!.auth).toBe(`Basic ${btoa('key:')}`);
  expect(toAlias(list[0]!)).toEqual({
    id: 'a', email: 'a@mine.com', description: 'Shop', forDomain: '', enabled: true, createdAt: Date.UTC(2026, 11, 1), lastActivityAt: null,
  });
});

test('create posts to the chosen domain and drops the domain details', async () => {
  const calls = mockFetch((_m, _u, body) => ({ body: { ...alias('n', body.name), domain: { ...domain, members: [{}] } } }));
  const created = await createForwardEmailClient('key').create({ prefix: 'shop', domain: 'd1', forDomain: 'https://shop.com' });

  expect(calls).toMatchObject([{ method: 'POST', path: '/v1/domains/d1/aliases', body: { name: 'shop', description: 'Used on shop.com' } }]);
  expect(created.domain).toEqual(domain);
  expect(toAlias(created).email).toBe('shop@mine.com');
});

test("updates send back the current description and labels, which the API would otherwise clear", async () => {
  const calls = mockFetch((method, _u, body) => ({
    body: method === 'GET' ? { ...alias('a'), description: 'Edited on the site' } : { ...alias('a'), ...body, domain: 'd1' },
  }));
  const client = createForwardEmailClient('key');

  const off = await client.setEnabled(alias('a'), false);
  expect(calls[1]).toMatchObject({ method: 'PUT', body: { is_enabled: false, description: 'Edited on the site', labels: ['work'] } });
  expect(toAlias(off)).toMatchObject({ email: 'a@mine.com', enabled: false, description: 'Edited on the site' });

  await client.setDescription(alias('a'), 'New');
  expect(calls[3]!.body).toEqual({ description: 'New', labels: ['work'] });
});

test('errors carry the message from the API', async () => {
  mockFetch(() => ({ status: 401, body: { statusCode: 401, error: 'Unauthorized', message: 'Invalid API token.' } }));
  await expect(createForwardEmailClient('bad').check()).rejects.toThrow('Forward Email 401: Invalid API token.');
});

test('webUrl searches the domain for the alias', async () => {
  expect(await createForwardEmailClient('key').webUrl(alias('a', 'my.shop'))).toBe(
    'https://forwardemail.net/my-account/domains/mine.com/aliases?q=my.shop',
  );
});

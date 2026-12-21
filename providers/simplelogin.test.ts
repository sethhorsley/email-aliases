import { afterEach, expect, test, vi } from 'vitest';
import { createSimpleLoginClient, toAlias } from './simplelogin';

type Route = (url: URL, init?: RequestInit) => unknown;

function mockFetch(route: Route) {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => Response.json(route(new URL(url), init), { status: 200 }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const alias = (id: number) => ({ id, email: `a${id}@sl.co`, enabled: true, note: null, creation_timestamp: 1000 + id });

afterEach(() => vi.unstubAllGlobals());

test('list follows pages until a short page', async () => {
  const fetchMock = mockFetch((url) => {
    const page = Number(url.searchParams.get('page_id'));
    return { aliases: page === 0 ? Array.from({ length: 20 }, (_, i) => alias(i)) : [alias(20)] };
  });
  const list = await createSimpleLoginClient('key').list();

  expect(list).toHaveLength(21);
  expect(list[20]).toEqual(alias(20));
  expect(toAlias(list[20]!)).toEqual({ id: '20', email: 'a20@sl.co', description: '', forDomain: '', enabled: true, createdAt: 1_020_000 });
  expect((fetchMock.mock.calls[0]![1]!.headers as Record<string, string>).Authentication).toBe('key');
});

test('create without prefix makes a random alias with note and hostname', async () => {
  const fetchMock = mockFetch(() => ({ id: 7, email: 'x@sl.co', enabled: true, note: 'Shop' }));
  const created = await createSimpleLoginClient('key').create({ description: 'Shop', forDomain: 'https://shop.com' });

  expect(created.email).toBe('x@sl.co');
  const [url, init] = fetchMock.mock.calls[0]!;
  expect(url).toBe('https://app.simplelogin.io/api/alias/random/new?hostname=shop.com');
  expect(JSON.parse(init!.body as string)).toEqual({ note: 'Shop' });
});

test('create with prefix uses the chosen signed suffix and default mailbox', async () => {
  const fetchMock = mockFetch((url) => {
    if (url.pathname === '/api/v2/mailboxes') return { mailboxes: [{ id: 1, default: false }, { id: 2, default: true }] };
    return { id: 9, email: 'shop@mine.com', enabled: true, note: null };
  });
  await createSimpleLoginClient('key').create({ prefix: 'shop', forDomain: 'https://shop.com', domain: '@mine.com.SIG' });
  // The signed suffix from domains() is used as is; no second options fetch (its random word would differ).
  expect(fetchMock.mock.calls.some(([u]) => String(u).includes('/alias/options'))).toBe(false);

  const [, init] = fetchMock.mock.calls.find(([u]) => String(u).includes('/custom/new'))!;
  expect(JSON.parse(init!.body as string)).toEqual({
    alias_prefix: 'shop',
    signed_suffix: '@mine.com.SIG',
    mailbox_ids: [2],
    note: 'Used on shop.com',
  });
});

test('retries after a 429 using Retry-After', async () => {
  let calls = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      ++calls === 1
        ? new Response('{}', { status: 429, headers: { 'Retry-After': '0' } })
        : Response.json({ aliases: [alias(1)] }),
    ),
  );
  expect(await createSimpleLoginClient('key').list()).toHaveLength(1);
  expect(calls).toBe(2);
});

test('stats maps the dashboard numbers', async () => {
  mockFetch(() => ({ nb_alias: 1162, nb_forward: 1078, nb_reply: 0, nb_block: 196 }));
  expect((await createSimpleLoginClient('key').stats()).map((s) => [s.label, s.value])).toEqual([
    ['Aliases', 1162],
    ['Forwarded', 1078],
    ['Replies/Sent', 0],
    ['Blocked', 196],
  ]);
});

test('domains keep the full suffix for display and the signed one for create', async () => {
  mockFetch(() => ({
    suffixes: [
      { suffix: '.uzfdv@seth4242.com', signed_suffix: '.uzfdv@seth4242.com.SIG', is_custom: true },
      { suffix: '.ab12@simplelogin.com', signed_suffix: 'x.SIG', is_custom: false },
    ],
  }));
  expect(await createSimpleLoginClient('key').domains()).toEqual([
    { value: '.uzfdv@seth4242.com.SIG', suffix: '.uzfdv@seth4242.com', group: 'Your domains' },
    { value: 'x.SIG', suffix: '.ab12@simplelogin.com', group: 'SimpleLogin domains' },
  ]);
});

const page = (from: number, extra: object = {}) => Array.from({ length: 20 }, (_, i) => ({ ...alias(from + i), ...extra }));

test('incremental list stops at the first unchanged page and keeps the cached rest', async () => {
  const cached = [...page(0), ...page(20), alias(40)];
  const newest = alias(99);
  const fetchMock = mockFetch((url) => {
    const p = Number(url.searchParams.get('page_id'));
    // New alias on top shifts everything down one.
    const all = [newest, ...cached];
    return { aliases: all.slice(p * 20, p * 20 + 20) };
  });
  const list = await createSimpleLoginClient('key').list(undefined, cached);

  // Page 0 has the new alias; page 1 (aliases 19..38) is unchanged, so it stops there.
  expect(fetchMock).toHaveBeenCalledTimes(2);
  expect(list.map((a) => a.id)).toEqual([99, ...cached.map((a) => a.id)]);
});

test('incremental list recognises unchanged aliases that Chrome storage gave back with sorted keys', async () => {
  const activity = { latest_activity: { timestamp: 5, action: 'forward', contact: { name: null, email: 'x@y.z' } } };
  const fresh = [...page(0, activity), ...page(20, activity), alias(40)];
  const sorted = (v: any): any =>
    v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v;
  const fetchMock = mockFetch((url) => {
    const p = Number(url.searchParams.get('page_id'));
    return { aliases: fresh.slice(p * 20, p * 20 + 20) };
  });
  expect(await createSimpleLoginClient('key').list(undefined, fresh.map(sorted))).toHaveLength(41);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

test('incremental list keeps going past pinned pages', async () => {
  const pinned = page(0, { pinned: true });
  const cached = [...pinned, ...page(20), alias(40)];
  const fetchMock = mockFetch((url) => {
    const p = Number(url.searchParams.get('page_id'));
    return { aliases: cached.slice(p * 20, p * 20 + 20) };
  });
  await createSimpleLoginClient('key').list(undefined, cached);
  // Pinned page 0 can't end it even though unchanged; page 1 can.
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

test('setEnabled toggles, and toggles back if the alias already had that state', async () => {
  const responses = [{ enabled: true }, { enabled: false }];
  const fetchMock = mockFetch(() => responses.shift());
  expect((await createSimpleLoginClient('key').setEnabled(alias(5), false)).enabled).toBe(false);
  expect(fetchMock.mock.calls.map(([u, init]) => [init!.method, new URL(String(u)).pathname])).toEqual([
    ['POST', '/api/aliases/5/toggle'],
    ['POST', '/api/aliases/5/toggle'],
  ]);
});

test('delete sends DELETE', async () => {
  const fetchMock = mockFetch(() => ({ deleted: true }));
  await createSimpleLoginClient('key').delete(alias(5));
  expect(fetchMock.mock.calls[0]![1]!.method).toBe('DELETE');
});

test('create notes the site when no description is given', async () => {
  const fetchMock = mockFetch(() => ({ id: 8, email: 'y@sl.co', enabled: true, note: null }));
  await createSimpleLoginClient('key').create({ forDomain: 'https://www.github.com' });
  expect(JSON.parse(fetchMock.mock.calls[0]![1]!.body as string)).toEqual({ note: 'Used on www.github.com' });
});

test('setDescription PATCHes the note', async () => {
  const fetchMock = mockFetch(() => ({ ok: true }));
  expect((await createSimpleLoginClient('key').setDescription(alias(5), 'shop')).note).toBe('shop');
  const [u, init] = fetchMock.mock.calls[0]!;
  expect([init!.method, new URL(String(u)).pathname, init!.body]).toEqual(['PATCH', '/api/aliases/5', '{"note":"shop"}']);
});

test('webUrl searches the dashboard for the address', async () => {
  expect(await createSimpleLoginClient('key').webUrl({ ...alias(5), email: 'healthcare.q2ck6@seth4242.com' })).toBe(
    'https://app.simplelogin.io/dashboard/?sort=&filter=&query=healthcare.q2ck6%40seth4242.com',
  );
});

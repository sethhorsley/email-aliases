import { afterEach, expect, test, vi } from 'vitest';
import { createFastmailClient, toAlias } from './fastmail';

const session = {
  apiUrl: 'https://api.fastmail.com/jmap/api/',
  primaryAccounts: { 'https://www.fastmail.com/dev/maskedemail': 'u123' },
};

function mockFetch(methodResponse: unknown) {
  const fetchMock = vi.fn(async (url: string) =>
    Response.json(url.endsWith('/session') ? session : { methodResponses: [methodResponse] }),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

afterEach(() => vi.unstubAllGlobals());

test('create sends MaskedEmail/set and returns the raw masked email', async () => {
  const fetchMock = mockFetch([
    'MaskedEmail/set',
    { created: { new: { id: 'm1', email: 'abc@fastmail.com', createdAt: '2026-01-02T03:04:05Z' } } },
    '0',
  ]);
  const alias = await createFastmailClient('tok').create({ description: 'Shop', forDomain: 'https://shop.com' });

  expect(alias).toEqual({
    id: 'm1',
    email: 'abc@fastmail.com',
    state: 'enabled',
    description: 'Shop',
    forDomain: 'https://shop.com',
    createdAt: '2026-01-02T03:04:05Z',
  });
  const [, init] = fetchMock.mock.calls[1] as unknown as [string, RequestInit];
  expect((init.headers as Record<string, string>).Authorization).toBe('Bearer tok');
  expect(JSON.parse(init.body as string).methodCalls[0]).toEqual([
    'MaskedEmail/set',
    { accountId: 'u123', create: { new: { state: 'enabled', description: 'Shop', forDomain: 'https://shop.com' } } },
    '0',
  ]);
});

test('list keeps soft-deleted aliases, marked deleted', async () => {
  mockFetch(['MaskedEmail/get', { list: [
    { id: 'a', email: 'a@x', state: 'enabled', forDomain: null, description: null },
    { id: 'b', email: 'b@x', state: 'deleted', forDomain: null, description: null },
  ] }, '0']);
  const list = await createFastmailClient('t').list();
  expect(list.map((m) => [m.id, toAlias(m).deleted])).toEqual([['a', false], ['b', true]]);
});

test('surfaces JMAP method errors', async () => {
  mockFetch(['error', { type: 'forbidden', description: 'nope' }, '0']);
  await expect(createFastmailClient('t').list()).rejects.toThrow('forbidden');
});

test('toAlias normalizes a masked email', () => {
  expect(
    toAlias({ id: 'm1', email: 'a@x', state: 'pending', forDomain: null, description: null, createdAt: '2026-01-02T03:04:05Z', url: null }),
  ).toEqual({ id: 'm1', email: 'a@x', description: '', forDomain: '', enabled: true, deleted: false, createdAt: Date.parse('2026-01-02T03:04:05Z') });
});

test('create turns a host-style prefix into a valid emailPrefix', async () => {
  const fetchMock = mockFetch(['MaskedEmail/set', { created: { new: { id: 'm2', email: 'shop_example_com.x1@fastmail.com' } } }, '0']);
  await createFastmailClient('t').create({ prefix: 'shop.example-co.com' });
  const [, init] = fetchMock.mock.calls[1] as unknown as [string, RequestInit];
  expect(JSON.parse(init.body as string).methodCalls[0][1].create.new.emailPrefix).toBe('shop_example_co_com');
});

const m = { id: 'm1', email: 'a@x', state: 'enabled' as const, forDomain: null, description: null };
const setArgs = (fetchMock: ReturnType<typeof mockFetch>) =>
  (fetchMock.mock.calls as unknown as [string, RequestInit][])
    .filter(([url]) => !url.endsWith('/session'))
    .map(([, init]) => JSON.parse(init.body as string).methodCalls[0][1]);

test('setEnabled, setDescription and softDelete update; delete destroys permanently', async () => {
  const fetchMock = mockFetch(['MaskedEmail/set', { updated: { m1: null }, destroyed: ['m1'] }, '0']);
  const client = createFastmailClient('t');

  expect((await client.setEnabled(m, false)).state).toBe('disabled');
  expect((await client.setDescription(m, 'shop')).description).toBe('shop');
  expect((await client.softDelete(m)).state).toBe('deleted');
  await client.delete(m);
  const [disable, describe, soft, destroy] = setArgs(fetchMock);
  expect(disable.update).toEqual({ m1: { state: 'disabled' } });
  expect(describe.update).toEqual({ m1: { description: 'shop' } });
  expect(soft.update).toEqual({ m1: { state: 'deleted' } });
  expect(destroy.destroy).toEqual(['m1']);
});

test('delete surfaces notDestroyed', async () => {
  mockFetch(['MaskedEmail/set', { notDestroyed: { m1: { type: 'forbidden', description: 'Not allowed' } } }, '0']);
  await expect(createFastmailClient('t').delete(m)).rejects.toThrow('Not allowed');
});

test('surfaces notUpdated errors', async () => {
  mockFetch(['MaskedEmail/set', { notUpdated: { m1: { type: 'notFound' } } }, '0']);
  await expect(
    createFastmailClient('t').setEnabled({ id: 'm1', email: 'a@x', state: 'enabled', forDomain: null, description: null }, false),
  ).rejects.toThrow('notFound');
});

test('webUrl points at the masked email settings page for this account', async () => {
  mockFetch(['MaskedEmail/get', { list: [] }, '0']);
  expect(await createFastmailClient('t').webUrl({ ...m, id: 'masked-154918908' })).toBe(
    'https://app.fastmail.com/settings/masked/masked-154918908?u=123', // account id u123
  );
});

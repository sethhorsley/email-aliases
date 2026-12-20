import { afterEach, expect, test, vi } from 'vitest';
import { createFastmailClient } from './fastmail';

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

test('create sends MaskedEmail/set and returns the alias', async () => {
  const fetchMock = mockFetch([
    'MaskedEmail/set',
    { created: { new: { id: 'm1', email: 'abc@fastmail.com', createdAt: '2026-01-02T03:04:05Z' } } },
    '0',
  ]);
  const alias = await createFastmailClient('tok').create({ description: 'Shop', forDomain: 'https://shop.com' });

  expect(alias).toEqual({
    id: 'm1',
    email: 'abc@fastmail.com',
    description: 'Shop',
    forDomain: 'https://shop.com',
    enabled: true,
    createdAt: Date.parse('2026-01-02T03:04:05Z'),
  });
  const [, init] = fetchMock.mock.calls[1] as unknown as [string, RequestInit];
  expect((init.headers as Record<string, string>).Authorization).toBe('Bearer tok');
  expect(JSON.parse(init.body as string).methodCalls[0]).toEqual([
    'MaskedEmail/set',
    { accountId: 'u123', create: { new: { state: 'enabled', description: 'Shop', forDomain: 'https://shop.com' } } },
    '0',
  ]);
});

test('list hides deleted aliases', async () => {
  mockFetch(['MaskedEmail/get', { list: [
    { id: 'a', email: 'a@x', state: 'enabled', forDomain: null, description: null },
    { id: 'b', email: 'b@x', state: 'deleted', forDomain: null, description: null },
  ] }, '0']);
  expect((await createFastmailClient('t').list()).map((a) => a.id)).toEqual(['a']);
});

test('surfaces JMAP method errors', async () => {
  mockFetch(['error', { type: 'forbidden', description: 'nope' }, '0']);
  await expect(createFastmailClient('t').list()).rejects.toThrow('forbidden');
});

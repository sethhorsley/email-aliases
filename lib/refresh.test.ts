import { beforeEach, expect, test, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { PROVIDERS } from './providers';
import { refresh } from './refresh';

const simplelogin = PROVIDERS.find((p) => p.id === 'simplelogin')!;
const list = vi.fn();
const raw = { id: 1, email: 'a@sl.co', enabled: true, note: null, creation_timestamp: 1, mailboxes: [] };

beforeEach(async () => {
  fakeBrowser.reset();
  list.mockReset().mockResolvedValue([raw]);
  simplelogin.createClient = () => ({ list, check: vi.fn(), create: vi.fn() });
  await simplelogin.token.setValue('key');
});

test('concurrent refreshes share one fetch, then the cache is fresh enough to skip', async () => {
  expect(await Promise.all([refresh(), refresh()])).toEqual([[], []]);
  expect(list).toHaveBeenCalledTimes(1);
  // Cached exactly as the provider returned it.
  expect((await simplelogin.aliases.getValue()).raw).toEqual([raw]);

  await refresh();
  expect(list).toHaveBeenCalledTimes(1);
});

test('force ignores the refresh throttle', async () => {
  await refresh();
  await refresh({ providerId: 'simplelogin', force: true });
  expect(list).toHaveBeenCalledTimes(2);
});

test('reports failures per provider', async () => {
  list.mockRejectedValue(new Error('429'));
  expect(await refresh()).toEqual(['SimpleLogin: 429']);
});

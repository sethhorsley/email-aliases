import { beforeEach, expect, test, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { PROVIDERS } from './providers';
import { refreshAll } from './refresh';

const simplelogin = PROVIDERS.find((p) => p.id === 'simplelogin')!;
const list = vi.fn();

beforeEach(async () => {
  fakeBrowser.reset();
  list.mockReset().mockResolvedValue([{ id: '1', email: 'a@sl.co', description: '', forDomain: '', enabled: true, createdAt: 0 }]);
  simplelogin.createClient = () => ({ list, check: vi.fn(), create: vi.fn() });
  await simplelogin.token.setValue('key');
});

test('concurrent refreshes share one fetch, then the cache is fresh enough to skip', async () => {
  expect(await Promise.all([refreshAll(), refreshAll()])).toEqual([[], []]);
  expect(list).toHaveBeenCalledTimes(1);
  expect((await simplelogin.aliases.getValue()).aliases).toHaveLength(1);

  await refreshAll();
  expect(list).toHaveBeenCalledTimes(1);
});

test('reports failures per provider', async () => {
  list.mockRejectedValue(new Error('429'));
  expect(await refreshAll()).toEqual(['SimpleLogin: 429']);
});

test('an outdated cache shape skips the refresh throttle', async () => {
  await simplelogin.aliases.setValue({
    aliases: [{ id: '1', email: 'a@sl.co', description: '', forDomain: '', enabled: true } as never],
    fetchedAt: Date.now(),
  });
  await refreshAll();
  expect(list).toHaveBeenCalledTimes(1);
});

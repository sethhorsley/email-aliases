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
  simplelogin.createClient = () => ({ list, check: vi.fn(), create: vi.fn(), setEnabled: vi.fn(), setDescription: vi.fn(), delete: vi.fn() });
  await simplelogin.token.setValue('key');
});

test('concurrent refreshes share one fetch', async () => {
  expect(await Promise.all([refresh(), refresh()])).toEqual([[], []]);
  expect(list).toHaveBeenCalledTimes(1);
  // Cached exactly as the provider returned it.
  expect((await simplelogin.aliases.getValue()).raw).toEqual([raw]);
});

test('passes the cache for incremental refreshes, but not when empty or full', async () => {
  await refresh();
  expect(list.mock.calls[0]![1]).toBeUndefined();
  await refresh();
  expect(list.mock.calls[1]![1]).toEqual([raw]);
  await refresh({ full: true });
  expect(list.mock.calls[2]![1]).toBeUndefined();
});

test('reports failures per provider', async () => {
  list.mockRejectedValue(new Error('429'));
  expect(await refresh()).toEqual(['SimpleLogin: 429']);
});

test('records refresh status, including progress and failures', async () => {
  const seen: string[] = [];
  simplelogin.refreshStatus.watch((s) => seen.push(s.state === 'refreshing' ? `refreshing:${s.progress ?? ''}` : s.state));
  list.mockImplementation(async (onProgress: (p: string) => void) => {
    onProgress('Fetched 20 aliases…');
    return [raw];
  });
  await refresh();
  await vi.waitFor(() => expect(seen).toEqual(['refreshing:', 'refreshing:Fetched 20 aliases…', 'idle']));

  list.mockRejectedValue(new Error('429'));
  await refresh({ full: true });
  expect(await simplelogin.refreshStatus.getValue()).toMatchObject({ state: 'error', error: '429' });
});

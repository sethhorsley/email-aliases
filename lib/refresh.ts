import { PROVIDERS, type Provider } from './providers';

/** `full` refetches everything instead of letting the provider reuse unchanged cached aliases. */
export type RefreshRequest = { type: 'aliases:refresh'; providerId?: string; full?: boolean };

// Runs in the background so a refresh outlives the popup, and so opening the popup several times
// joins the refresh already running instead of starting another one.
const inFlight = new Map<string, Promise<void>>();

async function refreshProvider(provider: Provider, token: string, full: boolean) {
  const cached = await provider.aliases.getValue();
  const startedAt = Date.now();
  await provider.refreshStatus.setValue({ state: 'refreshing', startedAt });
  try {
    const raw = await provider
      .createClient!(token)
      .list(
        (progress) => provider.refreshStatus.setValue({ state: 'refreshing', startedAt, progress }),
        full || cached.raw.length === 0 ? undefined : cached.raw,
      );
    await provider.aliases.setValue({ raw, fetchedAt: Date.now() });
    await provider.refreshStatus.setValue({ state: 'idle' });
  } catch (e) {
    await provider.refreshStatus.setValue({ state: 'error', error: (e as Error).message, at: Date.now() });
    throw e;
  }
}

/** A fresh worker has nothing in flight, so any "refreshing" left over is from a stopped worker. */
export async function clearStaleStatuses() {
  for (const p of PROVIDERS) {
    if ((await p.refreshStatus.getValue()).state === 'refreshing') await p.refreshStatus.setValue({ state: 'idle' });
  }
}

/**
 * Refreshes connected providers' alias caches (all, or just `providerId`). Resolves to one error
 * message per failure.
 */
export async function refresh({ providerId, full = false }: Omit<RefreshRequest, 'type'> = {}): Promise<string[]> {
  const errors = await Promise.all(
    PROVIDERS.filter((p) => !providerId || p.id === providerId).map(async (provider) => {
      const token = await provider.token.getValue();
      if (!token || !provider.createClient) return;
      let run = inFlight.get(provider.id);
      if (!run) {
        run = refreshProvider(provider, token, full).finally(() => inFlight.delete(provider.id));
        inFlight.set(provider.id, run);
      }
      try {
        await run;
      } catch (e) {
        return `${provider.name}: ${(e as Error).message}`;
      }
    }),
  );
  return errors.filter((e) => e !== undefined);
}

/** Asks the background to refresh; refreshes here if it can't be reached (e.g. not reloaded). */
export function requestRefresh(request: Omit<RefreshRequest, 'type'> = {}): Promise<string[]> {
  const message: RefreshRequest = { type: 'aliases:refresh', ...request };
  return browser.runtime.sendMessage(message).then(
    (errors) => errors ?? [], // no answer if the background was stopped midway
    () => refresh(request),
  );
}

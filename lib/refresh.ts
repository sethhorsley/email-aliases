import { PROVIDERS, type Provider } from './providers';

export type RefreshRequest = { type: 'aliases:refresh'; providerId?: string; force?: boolean };

// Runs in the background so a refresh outlives the popup, and so opening the popup several times
// joins the refresh already running instead of starting another one.
const inFlight = new Map<string, Promise<void>>();

async function refreshProvider(provider: Provider, token: string, force: boolean) {
  const cached = await provider.aliases.getValue();
  if (!force && Date.now() - cached.fetchedAt < provider.minRefreshMs) return;
  const raw = await provider.createClient!(token).list();
  await provider.aliases.setValue({ raw, fetchedAt: Date.now() });
}

/**
 * Refreshes connected providers' alias caches (all, or just `providerId`). `force` ignores
 * minRefreshMs. Resolves to one error message per failure.
 */
export async function refresh({ providerId, force = false }: Omit<RefreshRequest, 'type'> = {}): Promise<string[]> {
  const errors = await Promise.all(
    PROVIDERS.filter((p) => !providerId || p.id === providerId).map(async (provider) => {
      const token = await provider.token.getValue();
      if (!token || !provider.createClient) return;
      let run = inFlight.get(provider.id);
      if (!run) {
        run = refreshProvider(provider, token, force).finally(() => inFlight.delete(provider.id));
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
  return browser.runtime.sendMessage(message).catch(() => refresh(request));
}

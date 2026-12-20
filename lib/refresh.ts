import { PROVIDERS, type Provider } from './providers';

// Runs in the background so a refresh outlives the popup, and so opening the popup several times
// joins the refresh already running instead of starting another one.
const inFlight = new Map<string, Promise<void>>();

async function refreshProvider(provider: Provider, token: string) {
  const cached = await provider.aliases.getValue();
  // A cache written before a field existed (e.g. createdAt) refreshes now instead of waiting.
  const complete = cached.aliases.every((a) => a.createdAt !== undefined);
  if (complete && Date.now() - cached.fetchedAt < provider.minRefreshMs) return;
  const aliases = await provider.createClient!(token).list();
  await provider.aliases.setValue({ aliases, fetchedAt: Date.now() });
}

/** Refreshes every connected provider's alias cache. Resolves to one error message per failure. */
export async function refreshAll(): Promise<string[]> {
  const errors = await Promise.all(
    PROVIDERS.map(async (provider) => {
      const token = await provider.token.getValue();
      if (!token || !provider.createClient) return;
      let run = inFlight.get(provider.id);
      if (!run) {
        run = refreshProvider(provider, token).finally(() => inFlight.delete(provider.id));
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

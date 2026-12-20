import type { Provider } from './providers';

// Alias changes go to the provider first, then into the cache, which the popup is watching.

async function cachedRaw(provider: Provider, id: string) {
  const raw = (await provider.aliases.getValue()).raw.find((r) => provider.toAlias!(r).id === id);
  if (!raw) throw new Error('Alias not found in cache; refresh and try again');
  return raw;
}

async function replaceCached(provider: Provider, id: string, updated: unknown) {
  const cache = await provider.aliases.getValue();
  await provider.aliases.setValue({ ...cache, raw: cache.raw.map((r) => (provider.toAlias!(r).id === id ? updated : r)) });
}

export async function disableAlias(provider: Provider, token: string, id: string) {
  await replaceCached(provider, id, await provider.createClient!(token).disable(await cachedRaw(provider, id)));
}

export async function softDeleteAlias(provider: Provider, token: string, id: string) {
  const client = provider.createClient!(token);
  await replaceCached(provider, id, await client.softDelete!(await cachedRaw(provider, id)));
}

export async function deleteAlias(provider: Provider, token: string, id: string) {
  await provider.createClient!(token).delete(await cachedRaw(provider, id));
  const cache = await provider.aliases.getValue();
  await provider.aliases.setValue({ ...cache, raw: cache.raw.filter((r) => provider.toAlias!(r).id !== id) });
}

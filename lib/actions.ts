import type { AliasClient, Provider } from './providers';

// Alias changes go to the provider first, then into the cache, which the popup is watching.

async function cachedRaw(provider: Provider, id: string) {
  const raw = (await provider.aliases.getValue()).raw.find((r) => provider.toAlias!(r).id === id);
  if (!raw) throw new Error('Alias not found in cache; refresh and try again');
  return raw;
}

async function update(provider: Provider, token: string, id: string, change: (client: AliasClient<unknown>, raw: unknown) => Promise<unknown>) {
  const updated = await change(provider.createClient!(token), await cachedRaw(provider, id));
  const cache = await provider.aliases.getValue();
  await provider.aliases.setValue({ ...cache, raw: cache.raw.map((r) => (provider.toAlias!(r).id === id ? updated : r)) });
}

export const setAliasEnabled = (provider: Provider, token: string, id: string, enabled: boolean) =>
  update(provider, token, id, (c, raw) => c.setEnabled(raw, enabled));

export const setAliasDescription = (provider: Provider, token: string, id: string, description: string) =>
  update(provider, token, id, (c, raw) => c.setDescription(raw, description));

export const softDeleteAlias = (provider: Provider, token: string, id: string) =>
  update(provider, token, id, (c, raw) => c.softDelete!(raw));

export async function openInProvider(provider: Provider, token: string, id: string) {
  const url = await provider.createClient!(token).webUrl!(await cachedRaw(provider, id));
  await browser.tabs.create({ url });
}

export async function deleteAlias(provider: Provider, token: string, id: string) {
  await provider.createClient!(token).delete(await cachedRaw(provider, id));
  const cache = await provider.aliases.getValue();
  await provider.aliases.setValue({ ...cache, raw: cache.raw.filter((r) => provider.toAlias!(r).id !== id) });
}

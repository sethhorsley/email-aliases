import { useEffect, useState } from 'react';
import type { AliasCache } from '@/lib/providers';
import { refreshAll } from '@/lib/refresh';
import type { Alias } from '@/lib/types';
import type { Connected, ProviderAlias } from '../types';
import { CreateAlias } from './CreateAlias';
import { Header } from './Header';

export function Home({ connected, onSettings }: { connected: Connected[]; onSettings: () => void }) {
  const [byProvider, setByProvider] = useState<Record<string, Alias[]>>({});
  const [errors, setErrors] = useState<string[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [creating, setCreating] = useState(false);
  const [status, setStatus] = useState('');
  const [query, setQuery] = useState('');

  // Show the cache and follow it; the background refresh writes fresh lists into it.
  useEffect(() => {
    const unwatch = connected.map(({ provider }) => {
      const show = (cache: AliasCache) => setByProvider((prev) => ({ ...prev, [provider.id]: cache.aliases }));
      provider.aliases.getValue().then(show);
      return provider.aliases.watch(show);
    });
    setErrors([]);
    setRefreshing(true);
    browser.runtime
      .sendMessage('aliases:refresh')
      // No background listener (e.g. extension not reloaded after an update): refresh here instead.
      .catch(() => refreshAll())
      .then(
        (errs: string[]) => setErrors(errs),
        (e: Error) => setErrors([e.message]),
      )
      .finally(() => setRefreshing(false));
    return () => unwatch.forEach((u) => u());
  }, [connected]);

  // All providers interleaved, newest first.
  const aliases: ProviderAlias[] = connected
    .flatMap(({ provider }) => (byProvider[provider.id] ?? []).map((a) => ({ ...a, provider })))
    .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));

  // ponytail: substring match over the cache; swap in fuzzy search if this feels too strict.
  const q = query.trim().toLowerCase();
  const shown = q
    ? aliases.filter((a) => [a.email, a.description, a.forDomain].some((field) => field.toLowerCase().includes(q)))
    : aliases;

  async function copy(email: string) {
    await navigator.clipboard.writeText(email);
    setStatus(`Copied ${email}`);
  }

  return (
    <main>
      <Header
        title="Email Aliases"
        right={
          <button className="icon" onClick={onSettings} aria-label="Settings">
            ⚙
          </button>
        }
      />
      {creating ? (
        <CreateAlias
          connected={connected}
          onCancel={() => setCreating(false)}
          onCreated={async ({ provider, ...alias }) => {
            setCreating(false);
            await copy(alias.email);
            const cache = await provider.aliases.getValue();
            await provider.aliases.setValue({ ...cache, aliases: [alias, ...cache.aliases] });
          }}
        />
      ) : (
        <button onClick={() => setCreating(true)}>+ New alias</button>
      )}
      {status && <p role="status">{status}</p>}
      {refreshing && <small className="muted">Refreshing…</small>}
      {errors.map((e) => (
        <p role="alert" key={e}>
          {e}
        </p>
      ))}
      <input
        type="search"
        className="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={`Search ${aliases.length.toLocaleString()} aliases`}
        aria-label="Search aliases"
      />
      {q && shown.length === 0 && <p className="muted">No aliases match “{query}”.</p>}
      <ul>
        {shown.map((a) => (
          <li key={`${a.provider.id}:${a.id}`}>
            <button className="link" onClick={() => copy(a.email)} title="Copy">
              {a.email}
            </button>
            <small>
              {[
                a.description || a.forDomain,
                connected.length > 1 && a.provider.name,
                a.createdAt > 0 && new Date(a.createdAt).toLocaleDateString(),
              ]
                .filter(Boolean)
                .join(' · ')}
            </small>
          </li>
        ))}
      </ul>
    </main>
  );
}

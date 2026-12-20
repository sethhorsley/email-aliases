import { storage } from 'wxt/utils/storage';
import { useEffect, useState } from 'react';
import { cachedAliases, type AliasCache } from '@/lib/providers';
import { requestRefresh } from '@/lib/refresh';
import { SORTS, type SortKey } from '@/lib/sort';
import type { Alias } from '@/lib/types';
import type { Connected, ProviderAlias } from '../types';
import { CreateAlias } from './CreateAlias';
import { Header } from './Header';

const homeSort = storage.defineItem<SortKey>('local:home_sort', { fallback: 'newest' });

export function Home({ connected, onSettings }: { connected: Connected[]; onSettings: () => void }) {
  const [byProvider, setByProvider] = useState<Record<string, Alias[]>>({});
  const [errors, setErrors] = useState<string[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [status, setStatus] = useState('');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<SortKey>('newest');

  useEffect(() => {
    homeSort.getValue().then(setSort);
  }, []);

  // Show the cache and follow it; the background refresh writes fresh lists into it.
  useEffect(() => {
    const unwatch = connected.map(({ provider }) => {
      const show = (cache: AliasCache) =>
        setByProvider((prev) => ({ ...prev, [provider.id]: cachedAliases(provider, cache) }));
      provider.aliases.getValue().then(show);
      return provider.aliases.watch(show);
    });
    setErrors([]);
    setRefreshing(true);
    requestRefresh()
      .then(
        (errs: string[]) => setErrors(errs),
        (e: Error) => setErrors([e.message]),
      )
      .finally(() => setRefreshing(false));
    return () => unwatch.forEach((u) => u());
  }, [connected]);

  // All providers interleaved in one list.
  const aliases: ProviderAlias[] = connected
    .flatMap(({ provider }) => (byProvider[provider.id] ?? []).map((a) => ({ ...a, provider })))
    .sort(SORTS[sort].compare);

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
      <CreateAlias connected={connected} onCreated={(alias) => copy(alias.email)} />
      {status && <p role="status">{status}</p>}
      {refreshing && <small className="muted">Refreshing…</small>}
      {errors.map((e) => (
        <p role="alert" key={e}>
          {e}
        </p>
      ))}
      <div className="row search">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={`Search ${aliases.length.toLocaleString()} aliases`}
          aria-label="Search aliases"
        />
        <select
          value={sort}
          onChange={(e) => {
            const key = e.target.value as SortKey;
            setSort(key);
            homeSort.setValue(key);
          }}
          aria-label="Sort aliases"
        >
          {Object.entries(SORTS).map(([key, { label }]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </div>
      {q && shown.length === 0 && <p className="muted">No aliases match “{query}”.</p>}
      <ul>
        {shown.map((a) => {
          const details = [
            a.description || a.forDomain,
            connected.length > 1 && a.provider.name,
            a.createdAt > 0 && new Date(a.createdAt).toLocaleDateString(),
          ]
            .filter(Boolean)
            .join(' · ');
          return (
            <li key={`${a.provider.id}:${a.id}`}>
              <button className="link truncate" onClick={() => copy(a.email)} title={`Copy ${a.email}`}>
                {a.email}
              </button>
              <small className="truncate" title={details}>
                {details}
              </small>
            </li>
          );
        })}
      </ul>
    </main>
  );
}

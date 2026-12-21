import { storage } from 'wxt/utils/storage';
import { useEffect, useState } from 'react';
import { cachedAliases, type AliasCache } from '@/lib/providers';
import { requestRefresh } from '@/lib/refresh';
import { SORTS, type SortKey } from '@/lib/sort';
import type { Alias } from '@/lib/types';
import type { Connected, ProviderAlias } from '../types';
import { CreateAlias } from './CreateAlias';
import { AliasDetail } from './AliasDetail';
import { Header } from './Header';
import { BackIcon, CopyIcon, EditIcon, SearchIcon, SettingsIcon } from './icons';

const homeSort = storage.defineItem<SortKey>('local:home_sort', { fallback: 'newest' });

export function Home({ connected, onSettings }: { connected: Connected[]; onSettings: () => void }) {
  const [byProvider, setByProvider] = useState<Record<string, Alias[]>>({});
  const [errors, setErrors] = useState<string[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [status, setStatus] = useState('');
  const [query, setQuery] = useState('');
  const [openKey, setOpenKey] = useState<string | null>(null);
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

  const keyOf = (a: ProviderAlias) => `${a.provider.id}:${a.id}`;
  const tokenOf = (a: ProviderAlias) => connected.find((c) => c.provider === a.provider)!.token;

  const opened = openKey ? aliases.find((x) => keyOf(x) === openKey) : undefined;

  useEffect(() => {
    if (!status) return;
    const timer = setTimeout(() => setStatus(''), 2000);
    return () => clearTimeout(timer);
  }, [status]);

  return (
    <main className="page home">
      <Header
        title="Email Aliases"
        right={
          <>
            {refreshing && <span className="spinner" role="status" aria-label="Refreshing" title="Refreshing…" />}
            <button className="icon-btn" onClick={onSettings} aria-label="Settings" title="Settings">
              <SettingsIcon />
            </button>
          </>
        }
      />
      <CreateAlias connected={connected} onCreated={(alias) => copy(alias.email)} />
      {errors.map((e) => (
        <p className="alert" role="alert" key={e}>
          {e}
        </p>
      ))}
      {opened && (
        <div className="item-view">
          <div className="item-head">
            <button className="icon-btn" onClick={() => setOpenKey(null)} aria-label="Back to list" title="Back">
              <BackIcon />
            </button>
            <button className="alias" onClick={() => copy(opened.email)} aria-label={`Copy ${opened.email}`} title="Click to copy">
              <span className="alias-email item-email">
                <img className="provider-icon" src={opened.provider.icon} alt={opened.provider.name} />
                <span>{opened.email}</span>
                <CopyIcon />
              </span>
            </button>
          </div>
          <div className="item-badges">
            <span className={`badge badge-state-${opened.deleted ? 'deleted' : opened.enabled ? 'enabled' : 'disabled'}`}>
              {opened.deleted ? 'Deleted' : opened.enabled ? 'Enabled' : 'Disabled'}
            </span>
          </div>
          <AliasDetail key={openKey} alias={opened} token={tokenOf(opened)} onStatus={setStatus} />
        </div>
      )}
      {/* Kept mounted (hidden) while an alias is open, so search, sort and scroll survive going back. */}
      <div className="toolbar" hidden={!!opened}>
        <label className="search-field">
          <SearchIcon />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Search ${aliases.length.toLocaleString()} aliases`}
            aria-label="Search aliases"
          />
        </label>
        <select
          className="sort"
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
      <ul className="alias-list" hidden={!!opened}>
        {q && shown.length === 0 && <li className="empty">No aliases match “{query}”.</li>}
        {shown.map((a) => (
          <li key={keyOf(a)} className={a.enabled ? 'alias-row' : 'alias-row is-disabled'}>
            <div className="alias-line">
            {/* Left: copy. Right: badges/date, which turn into an Edit button on hover. */}
            <button className="alias" onClick={() => copy(a.email)} aria-label={`Copy ${a.email}`} title="Click to copy">
              <span className="alias-main">
                <span className="alias-email">
                  <img className="provider-icon" src={a.provider.icon} alt={a.provider.name} title={a.provider.name} />
                  <span className="truncate">{a.email}</span>
                  <CopyIcon />
                </span>
                <span className="alias-meta truncate">{a.description || a.forDomain || 'No description'}</span>
              </span>
            </button>
            <button className="alias-open" onClick={() => setOpenKey(keyOf(a))} aria-label={`Edit ${a.email}`} title="Edit">
              <span className="alias-side">
                {a.deleted ? (
                  <span className="badge badge-deleted">Deleted</span>
                ) : (
                  !a.enabled && <span className="badge">Disabled</span>
                )}
                {a.createdAt > 0 && (
                  <time dateTime={new Date(a.createdAt).toISOString()}>
                    {new Date(a.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
                  </time>
                )}
              </span>
              <span className="edit-hint">
                <EditIcon />
                Edit
              </span>
            </button>
            </div>
          </li>
        ))}
      </ul>
      {status && (
        <div className="toast" role="status">
          {status}
        </div>
      )}
    </main>
  );
}

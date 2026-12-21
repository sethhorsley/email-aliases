import { storage } from 'wxt/utils/storage';
import { useEffect, useState } from 'react';
import { cachedAliases } from '@/lib/providers';
import { requestRefresh } from '@/lib/refresh';
import { SORTS, type SortKey } from '@/lib/sort';
import type { Alias } from '@/lib/types';
import type { Connected, ProviderAlias } from '../types';
import { CreateAlias } from './CreateAlias';
import { openInProvider } from '@/lib/actions';
import { AliasDetail } from './AliasDetail';
import { Header } from './Header';
import { BackIcon, CopyIcon, EditIcon, ExternalIcon, SearchIcon, SettingsIcon } from './icons';

const homeSort = storage.defineItem<SortKey>('local:home_sort', { fallback: 'newest' });

export function Home({ connected, onSettings }: { connected: Connected[]; onSettings: () => void }) {
  /** Undefined until every provider's cache is read. */
  const [byProvider, setByProvider] = useState<Record<string, Alias[]>>();
  const [errors, setErrors] = useState<string[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [status, setStatus] = useState('');
  const [query, setQuery] = useState('');
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [sort, setSort] = useState<SortKey>('newest');

  // Show the cache and follow it; the background refresh writes fresh lists into it.
  useEffect(() => {
    const updates: Record<string, Alias[]> = {}; // changes since opening; newer than the first read
    const unwatch = connected.map(({ provider }) =>
      provider.aliases.watch((cache) => {
        updates[provider.id] = cachedAliases(provider, cache);
        setByProvider((prev) => prev && { ...prev, ...updates });
      }),
    );
    // All at once, with the saved sort, so the list is drawn once instead of filling in and reshuffling.
    Promise.all([
      homeSort.getValue(),
      Promise.all(connected.map(async ({ provider }) => [provider.id, cachedAliases(provider, await provider.aliases.getValue())] as const)),
    ]).then(([savedSort, entries]) => {
      setSort(savedSort);
      setByProvider({ ...Object.fromEntries(entries), ...updates });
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
    .flatMap(({ provider }) => (byProvider?.[provider.id] ?? []).map((a) => ({ ...a, provider })))
    // Soft-deleted ones stay cached; they're managed under the provider's settings.
    .filter((a) => !a.deleted)
    .sort(SORTS[sort].compare);

  // ponytail: substring match over the cache; swap in fuzzy search if this feels too strict.
  const q = query.trim().toLowerCase();
  const shown = q
    ? aliases.filter((a) => [a.email, a.description, a.forDomain].some((field) => field.toLowerCase().includes(q)))
    : aliases;

  async function copy(email: string) {
    try {
      await navigator.clipboard.writeText(email);
      setStatus(`Copied ${email}`);
    } catch {
      setStatus(`Couldn't copy ${email}`);
    }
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
            <span className={`badge badge-state-${opened.enabled ? 'enabled' : 'disabled'}`}>
              {opened.enabled ? 'Enabled' : 'Disabled'}
            </span>
            {opened.provider.createClient!(tokenOf(opened)).webUrl && (
              <button
                className="link-btn"
                onClick={() =>
                  openInProvider(opened.provider, tokenOf(opened), opened.id).catch((e) =>
                    setErrors((list) => [...list, `${opened.provider.name}: ${(e as Error).message}`]),
                  )
                }
              >
                Open in {opened.provider.name}
                <ExternalIcon />
              </button>
            )}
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
            placeholder={byProvider ? `Search ${aliases.length.toLocaleString()} aliases` : 'Search aliases'}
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
            <button className="alias-open" onClick={() => setOpenKey(keyOf(a))} aria-label={`View ${a.email}`} title="View and edit">
              <span className="edit-hint">
                <EditIcon />
                View
              </span>
              <span className="alias-side">
                {a.createdAt > 0 && (
                  <time dateTime={new Date(a.createdAt).toISOString()}>
                    {new Date(a.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
                  </time>
                )}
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

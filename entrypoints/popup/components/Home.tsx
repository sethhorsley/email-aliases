import { storage } from 'wxt/utils/storage';
import { useEffect, useState } from 'react';
import { cachedAliases, type AliasCache } from '@/lib/providers';
import { requestRefresh } from '@/lib/refresh';
import { SORTS, type SortKey } from '@/lib/sort';
import type { Alias } from '@/lib/types';
import type { Connected, ProviderAlias } from '../types';
import { CreateAlias } from './CreateAlias';
import { deleteAlias, disableAlias, softDeleteAlias } from '@/lib/actions';
import { ConfirmDialog } from './ConfirmDialog';
import { Header } from './Header';
import { CopyIcon, DisableIcon, SearchIcon, SettingsIcon, TrashIcon } from './icons';

const homeSort = storage.defineItem<SortKey>('local:home_sort', { fallback: 'newest' });

export function Home({ connected, onSettings }: { connected: Connected[]; onSettings: () => void }) {
  const [byProvider, setByProvider] = useState<Record<string, Alias[]>>({});
  const [errors, setErrors] = useState<string[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [status, setStatus] = useState('');
  const [query, setQuery] = useState('');
  const [pending, setPending] = useState<string | null>(null); // key of the alias being disabled
  const [deleting, setDeleting] = useState<{ alias: ProviderAlias; busy: boolean; error?: string } | null>(null);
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

  const canSoftDelete = (a: ProviderAlias) => !!a.provider.createClient!(tokenOf(a)).softDelete;
  // Like masked-email-manager: only never-used, already-deleted addresses can be destroyed.
  const canDestroy = (a: ProviderAlias) => !a.deleted || !a.lastActivityAt;

  // Enabled → disable. Disabled → soft delete where the provider has it (Fastmail), otherwise
  // permanent delete with confirmation. Soft-deleted → permanent delete with confirmation.
  async function act(a: ProviderAlias, action: 'disable' | 'softDelete') {
    setPending(keyOf(a));
    try {
      if (action === 'disable') await disableAlias(a.provider, tokenOf(a), a.id);
      else await softDeleteAlias(a.provider, tokenOf(a), a.id);
      setStatus(`${action === 'disable' ? 'Disabled' : 'Deleted'} ${a.email}`);
    } catch (e) {
      setErrors((list) => [...list, `${a.provider.name}: ${(e as Error).message}`]);
    } finally {
      setPending(null);
    }
  }

  async function confirmDelete() {
    if (!deleting) return;
    const { alias } = deleting;
    setDeleting({ alias, busy: true });
    try {
      await deleteAlias(alias.provider, tokenOf(alias), alias.id);
      setDeleting(null);
      setStatus(`Permanently deleted ${alias.email}`);
    } catch (e) {
      setDeleting({ alias, busy: false, error: (e as Error).message });
    }
  }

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
      <div className="toolbar">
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
      <ul className="alias-list">
        {q && shown.length === 0 && <li className="empty">No aliases match “{query}”.</li>}
        {shown.map((a) => (
          <li key={keyOf(a)} className={a.enabled ? 'alias-row' : 'alias-row is-disabled'}>
            <button className="alias" onClick={() => copy(a.email)} title={`Copy ${a.email}`}>
              <span className="alias-main">
                <span className="alias-email truncate">{a.email}</span>
                <span className="alias-meta truncate">{a.description || a.forDomain || 'No description'}</span>
              </span>
              <span className="alias-side">
                {a.deleted ? (
                  <span className="badge badge-deleted">Deleted</span>
                ) : (
                  !a.enabled && <span className="badge">Disabled</span>
                )}
                {connected.length > 1 && <span className={`badge badge-${a.provider.id}`}>{a.provider.name}</span>}
                {a.createdAt > 0 && (
                  <time dateTime={new Date(a.createdAt).toISOString()}>
                    {new Date(a.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
                  </time>
                )}
              </span>
              <span className="copy-hint">
                <CopyIcon />
              </span>
            </button>
            {pending === keyOf(a) ? (
              <span className="icon-btn row-action" aria-label="Working…">
                <span className="spinner" />
              </span>
            ) : a.enabled ? (
              <button className="icon-btn row-action" onClick={() => act(a, 'disable')} aria-label={`Disable ${a.email}`} title="Disable">
                <DisableIcon />
              </button>
            ) : !a.deleted && canSoftDelete(a) ? (
              <button
                className="icon-btn row-action danger-icon"
                onClick={() => act(a, 'softDelete')}
                aria-label={`Delete ${a.email}`}
                title="Delete (mail bounces; can be permanently deleted after)"
              >
                <TrashIcon />
              </button>
            ) : canDestroy(a) ? (
              <button
                className={`icon-btn row-action danger-icon${a.deleted ? ' is-danger' : ''}`}
                onClick={() => setDeleting({ alias: a, busy: false })}
                aria-label={`Permanently delete ${a.email}`}
                title="Permanently delete"
              >
                <TrashIcon />
              </button>
            ) : (
              <span
                className="icon-btn row-action"
                title={`${a.provider.name} only allows permanently deleting addresses that never received mail`}
              />
            )}
          </li>
        ))}
      </ul>
      {deleting && (
        <ConfirmDialog
          title="Permanently delete alias?"
          confirmLabel="Delete permanently"
          busy={deleting.busy}
          error={deleting.error}
          onConfirm={confirmDelete}
          onCancel={() => !deleting.busy && setDeleting(null)}
        >
          <p>
            <strong>{deleting.alias.email}</strong> will be permanently deleted from {deleting.alias.provider.name}.
            Mail sent to it will stop arriving. This can't be undone.
          </p>
        </ConfirmDialog>
      )}
      {status && (
        <div className="toast" role="status">
          {status}
        </div>
      )}
    </main>
  );
}

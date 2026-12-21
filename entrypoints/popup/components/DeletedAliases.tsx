import { useState } from 'react';
import { deleteAlias, setAliasEnabled } from '@/lib/actions';
import { cachedAliases, type AliasCache, type Provider } from '@/lib/providers';
import type { Alias } from '@/lib/types';
import { ConfirmDialog } from './ConfirmDialog';

// Like masked-email-manager: a soft-deleted address can be destroyed only if it never received mail.
const destroyable = (a: Alias) => !a.lastActivityAt;

/** Soft-deleted aliases (hidden from the home list), for providers that keep them (Fastmail). */
export function DeletedAliases({ provider, token, cache }: { provider: Provider; token: string; cache: AliasCache }) {
  const [confirm, setConfirm] = useState<{ targets: Alias[]; busy?: boolean; error?: string } | null>(null);
  const [restoring, setRestoring] = useState<string | null>(null);
  const [error, setError] = useState('');

  // Restore = enable again; it goes back to the alias list.
  async function restore(a: Alias) {
    setRestoring(a.id);
    setError('');
    try {
      await setAliasEnabled(provider, token, a.id, true);
    } catch (e) {
      setError(`${a.email}: ${(e as Error).message}`);
    } finally {
      setRestoring(null);
    }
  }
  const deleted = cachedAliases(provider, cache)
    .filter((a) => a.deleted)
    .sort((a, b) => b.createdAt - a.createdAt);
  const eligible = deleted.filter(destroyable);

  async function destroy() {
    if (!confirm) return;
    setConfirm({ ...confirm, busy: true });
    try {
      // ponytail: one request per alias; Fastmail can destroy many in one call if this gets slow.
      for (const a of confirm.targets) await deleteAlias(provider, token, a.id);
      setConfirm(null);
    } catch (e) {
      setConfirm({ ...confirm, busy: false, error: (e as Error).message });
    }
  }

  return (
    <section>
      <h2>Deleted aliases</h2>
      <p className="muted">
        {deleted.length === 0
          ? 'None. Deleting an alias here bounces its mail but keeps it until you delete it permanently.'
          : `${deleted.length.toLocaleString()} deleted. Mail to them bounces. Hidden from the alias list.`}
      </p>
      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
      {deleted.length > 0 && (
        <>
          <ul className="deleted-list">
            {deleted.map((a) => (
              <li key={a.id}>
                <span className="deleted-main">
                  <span className="truncate">{a.email}</span>
                  <small className="truncate">{a.description || a.forDomain || 'No description'}</small>
                </span>
                <button className="small" disabled={restoring === a.id} onClick={() => restore(a)} title="Restore and enable">
                  {restoring === a.id ? 'Restoring…' : 'Restore'}
                </button>
                <button
                  className="danger small"
                  disabled={!destroyable(a)}
                  title={destroyable(a) ? 'Delete permanently' : `${provider.name} only allows this for addresses that never received mail`}
                  onClick={() => setConfirm({ targets: [a] })}
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
          {eligible.length > 0 && (
            <button className="danger" onClick={() => setConfirm({ targets: eligible })}>
              Delete {eligible.length === deleted.length ? 'all' : `${eligible.length} of ${deleted.length}`} permanently
            </button>
          )}
          {eligible.length < deleted.length && (
            <p className="muted deleted-note">
              <small>Addresses that ever received mail can't be permanently deleted in {provider.name}.</small>
            </p>
          )}
        </>
      )}
      {confirm && (
        <ConfirmDialog
          title={confirm.targets.length === 1 ? 'Permanently delete alias?' : `Permanently delete ${confirm.targets.length} aliases?`}
          confirmLabel="Delete permanently"
          busy={confirm.busy}
          error={confirm.error}
          onConfirm={destroy}
          onCancel={() => !confirm.busy && setConfirm(null)}
        >
          <p>
            {confirm.targets.length === 1 ? <strong>{confirm.targets[0]!.email}</strong> : `${confirm.targets.length} aliases`}{' '}
            will be permanently deleted from {provider.name}. This can't be undone.
          </p>
        </ConfirmDialog>
      )}
    </section>
  );
}

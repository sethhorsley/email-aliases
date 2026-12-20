import { useEffect, useState } from 'react';
import { deleteAlias, setAliasDescription, setAliasEnabled, softDeleteAlias } from '@/lib/actions';
import type { ProviderAlias } from '../types';
import { ConfirmDialog } from './ConfirmDialog';
import { Header } from './Header';
import { CopyIcon } from './icons';

const fullDate = (ms: number) => new Date(ms).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/** One alias: copy, enable/disable, edit description, delete. Reads the live alias from the parent's
 * cache-backed list, so every change shows up as soon as the cache is written. */
export function AliasDetail({
  alias: a,
  token,
  onBack,
  onCopy,
  onStatus,
}: {
  alias: ProviderAlias;
  token: string;
  onBack: () => void;
  onCopy: (email: string) => void;
  onStatus: (message: string) => void;
}) {
  const [draft, setDraft] = useState(a.description);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [confirming, setConfirming] = useState<{ busy: boolean; error?: string } | null>(null);

  useEffect(() => setDraft(a.description), [a.id, a.description]);

  const canSoftDelete = !!a.provider.createClient!(token).softDelete;
  // Like masked-email-manager: a soft-deleted address can be destroyed only if it never received mail.
  const canDestroy = !a.deleted || !a.lastActivityAt;

  async function run(label: string, action: () => Promise<unknown>, done: string) {
    setBusy(label);
    setError('');
    try {
      await action();
      onStatus(done);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function destroy() {
    setConfirming({ busy: true });
    try {
      await deleteAlias(a.provider, token, a.id);
      onStatus(`Permanently deleted ${a.email}`);
      onBack();
    } catch (e) {
      setConfirming({ busy: false, error: (e as Error).message });
    }
  }

  const state = a.deleted ? 'Deleted' : a.enabled ? 'Enabled' : 'Disabled';

  return (
    <main className="page detail">
      <Header title="Alias" onBack={onBack} />

      <div className="detail-email">
        <span>{a.email}</span>
        <button className="icon-btn" onClick={() => onCopy(a.email)} aria-label={`Copy ${a.email}`} title="Copy">
          <CopyIcon />
        </button>
      </div>
      <div className="row badges">
        <span className={`badge badge-${a.provider.id}`}>{a.provider.name}</span>
        <span className={`badge badge-state-${state.toLowerCase()}`}>{state}</span>
      </div>

      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}

      <label className="switch">
        <input
          type="checkbox"
          role="switch"
          checked={a.enabled && !a.deleted}
          disabled={!!busy || a.deleted}
          onChange={(e) => {
            const on = e.target.checked;
            run('toggle', () => setAliasEnabled(a.provider, token, a.id, on), `${on ? 'Enabled' : 'Disabled'} ${a.email}`);
          }}
        />
        <span className="switch-text">
          <strong>Forwarding</strong>
          <small>
            {a.deleted ? 'Deleted: mail bounces' : a.enabled ? 'Mail is delivered to you' : 'Mail is not delivered'}
          </small>
        </span>
        {busy === 'toggle' && <span className="spinner" />}
      </label>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          run('describe', () => setAliasDescription(a.provider, token, a.id, draft.trim()), 'Description saved');
        }}
      >
        <label>
          Description
          <textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={3} placeholder="What is this alias for?" />
        </label>
        <div className="row end">
          {draft !== a.description && (
            <button type="button" onClick={() => setDraft(a.description)}>
              Reset
            </button>
          )}
          <button className="primary" disabled={!!busy || draft.trim() === a.description}>
            {busy === 'describe' ? 'Saving…' : 'Save'}
          </button>
        </div>
      </form>

      <dl className="facts">
        {a.forDomain && (
          <>
            <dt>Site</dt>
            <dd className="truncate" title={a.forDomain}>
              {a.forDomain}
            </dd>
          </>
        )}
        {a.createdAt > 0 && (
          <>
            <dt>Created</dt>
            <dd>{fullDate(a.createdAt)}</dd>
          </>
        )}
        <dt>Last email</dt>
        <dd>{a.lastActivityAt ? fullDate(a.lastActivityAt) : 'Never'}</dd>
      </dl>

      <div className="stack">
        {!a.deleted && canSoftDelete && (
          <button
            className="danger"
            disabled={!!busy}
            onClick={() => run('delete', () => softDeleteAlias(a.provider, token, a.id), `Deleted ${a.email}`)}
          >
            {busy === 'delete' ? 'Deleting…' : 'Delete'}
          </button>
        )}
        {(a.deleted || !canSoftDelete) &&
          (canDestroy ? (
            <button className="danger" disabled={!!busy} onClick={() => setConfirming({ busy: false })}>
              Delete permanently
            </button>
          ) : (
            <small>{a.provider.name} only lets you permanently delete addresses that never received mail.</small>
          ))}
      </div>

      {confirming && (
        <ConfirmDialog
          title="Permanently delete alias?"
          confirmLabel="Delete permanently"
          busy={confirming.busy}
          error={confirming.error}
          onConfirm={destroy}
          onCancel={() => !confirming.busy && setConfirming(null)}
        >
          <p>
            <strong>{a.email}</strong> will be permanently deleted from {a.provider.name}. Mail sent to it will stop
            arriving. This can't be undone.
          </p>
        </ConfirmDialog>
      )}
    </main>
  );
}

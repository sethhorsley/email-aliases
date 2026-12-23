import { useEffect, useState, type FormEvent } from 'react';
import { liveCount, summarizeRequests, type AliasCache, type Provider, type RefreshStatus, type RequestLog } from '@/lib/providers';
import { requestRefresh } from '@/lib/refresh';
import type { Stat } from '@/lib/types';
import { DeletedAliases } from './DeletedAliases';
import { Header } from './Header';
import { SettingSwitch } from './SettingSwitch';

export function ProviderSettings({
  provider,
  savedToken,
  onBack,
  onSaved,
  onRemoved,
}: {
  provider: Provider;
  savedToken?: string;
  onBack: () => void;
  onSaved: () => void;
  onRemoved: () => void;
}) {
  const [token, setToken] = useState(savedToken ?? '');
  const [stats, setStats] = useState<Stat[]>([]);
  const [cache, setCache] = useState<AliasCache | null>(null);
  const [status, setStatus] = useState<RefreshStatus>({ state: 'idle' });
  const [requestLog, setRequestLog] = useState<RequestLog>([]);

  useEffect(() => {
    provider.aliases.getValue().then(setCache);
    provider.refreshStatus.getValue().then(setStatus);
    provider.requests.getValue().then(setRequestLog);
    const unwatch = [
      provider.aliases.watch(setCache),
      provider.refreshStatus.watch(setStatus),
      provider.requests.watch(setRequestLog),
    ];
    return () => unwatch.forEach((u) => u());
  }, [provider]);

  // Errors also land in refreshStatus, which is what's shown.
  // Full: the only way to pick up deletions or quiet edits made outside the extension.
  const refreshNow = () => requestRefresh({ providerId: provider.id, full: true });

  useEffect(() => {
    if (!savedToken) return;
    // Cached count first, then the provider's own stats if it has an endpoint for them.
    provider.aliases
      .getValue()
      .then((c) => setStats((prev) => (prev.length ? prev : [{ label: 'Aliases', period: 'Cached', value: liveCount(provider, c) }])));
    provider.createClient!(savedToken).stats?.().then(setStats, () => {});
  }, [provider, savedToken]);
  const [check, setCheck] = useState<{ ok: boolean; message: string } | null>(null);
  const [checking, setChecking] = useState(false);

  async function checkToken() {
    setChecking(true);
    setCheck(null);
    try {
      await provider.createClient!(token.trim()).check();
      setCheck({ ok: true, message: 'Key works.' });
    } catch (err) {
      setCheck({ ok: false, message: (err as Error).message });
    } finally {
      setChecking(false);
    }
  }

  // Saves without checking, by request: a bad key just shows an error on the home page.
  async function save(e: FormEvent) {
    e.preventDefault();
    await provider.domains.removeValue(); // may be another account's
    await provider.token.setValue(token.trim());
    onSaved();
  }

  // Asked in the page: Safari on iOS doesn't show confirm() in extension popups, it just returns false.
  const [confirmingRemove, setConfirmingRemove] = useState(false);

  async function remove() {
    await provider.aliases.removeValue();
    await provider.domains.removeValue();
    await provider.requests.removeValue();
    await provider.lastDomain.removeValue();
    await provider.refreshStatus.removeValue();
    await provider.addRandom.removeValue();
    await provider.hideShared.removeValue();
    await provider.token.setValue(null);
    onRemoved();
  }

  const usage = summarizeRequests(requestLog);

  return (
    <main className="page">
      <Header title={savedToken ? `${provider.name} settings` : `Add ${provider.name}`} onBack={onBack} />
      {stats.length > 0 && (
        <dl className="stats">
          {stats.map((s) => (
            <div key={s.label}>
              <dt>
                {s.label} <small className="muted">{s.period}</small>
              </dt>
              <dd>{s.value.toLocaleString()}</dd>
            </div>
          ))}
        </dl>
      )}
      <form onSubmit={save}>
        <label>
          API key
          <input
            type="password"
            value={token}
            onChange={(e) => {
              setToken(e.target.value);
              setCheck(null);
            }}
            required
            autoFocus={!savedToken}
          />
        </label>
        <small>
          {provider.tokenHelp}{' '}
          {provider.tokenUrl && (
            <a href={provider.tokenUrl} target="_blank" rel="noreferrer">
              Get an API key
            </a>
          )}
        </small>
        <div className="row">
          <button type="button" onClick={checkToken} disabled={checking || !token.trim()}>
            {checking ? 'Checking…' : 'Check key'}
          </button>
          <button className="primary">Save</button>
        </div>
      </form>
      {check && (
        <p role={check.ok ? 'status' : 'alert'} className={check.ok ? 'muted' : 'alert'}>
          {check.message}
        </p>
      )}
      {savedToken && (provider.canAddRandom || provider.sharedDomains) && (
        <section>
          <h2>New aliases</h2>
          {provider.canAddRandom && (
            <SettingSwitch
              setting={provider.addRandom}
              title="Add random characters"
              hint="stripe.x7k2p@… instead of stripe@…, so addresses are harder to guess"
            />
          )}
          {provider.sharedDomains && (
            <SettingSwitch
              setting={provider.hideShared}
              title={`Hide ${provider.sharedDomains}`}
              hint="Only show your own domains when creating an alias"
            />
          )}
        </section>
      )}
      {savedToken && cache && (
        <section>
          <h2>Cache</h2>
          <p className="muted">
            {cache.raw.length.toLocaleString()} aliases
            {cache.fetchedAt > 0 && `, updated ${new Date(cache.fetchedAt).toLocaleString()}`}
          </p>
          <button onClick={refreshNow} disabled={status.state === 'refreshing'}>
            {status.state === 'refreshing' ? 'Refreshing…' : 'Refresh aliases'}
          </button>
          {status.state === 'refreshing' && (
            <p role="status" className="muted">
              Started {new Date(status.startedAt).toLocaleTimeString()}
              {status.progress && ` · ${status.progress}`}
            </p>
          )}
          {status.state === 'error' && (
            <p role="alert" className="alert">
              Last refresh failed at {new Date(status.at).toLocaleTimeString()}: {status.error}
            </p>
          )}
        </section>
      )}
      {savedToken && cache && provider.createClient!(savedToken).softDelete && (
        <DeletedAliases provider={provider} token={savedToken} cache={cache} />
      )}
      {savedToken && (
        <section>
          <h2>API requests</h2>
          <p className="muted">
            {usage.lastMinute} in the last minute · {usage.lastHour} in the last hour · {usage.lastDay} in the last 24
            hours
            {usage.rateLimitedLastDay > 0 && ` (${usage.rateLimitedLastDay} rate-limited)`}
          </p>
        </section>
      )}
      {savedToken &&
        (confirmingRemove ? (
          <section>
            <p role="alert">Remove {provider.name}? Its API key and saved data will be deleted.</p>
            <div className="row">
              <button onClick={() => setConfirmingRemove(false)}>Cancel</button>
              <button className="danger" onClick={remove}>
                Remove
              </button>
            </div>
          </section>
        ) : (
          <button className="danger" onClick={() => setConfirmingRemove(true)}>
            Remove {provider.name}
          </button>
        ))}
    </main>
  );
}

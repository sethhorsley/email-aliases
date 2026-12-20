import { useEffect, useState, type FormEvent } from 'react';
import type { Provider } from '@/lib/providers';
import type { Stat } from '@/lib/types';
import { Header } from './Header';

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

  useEffect(() => {
    if (!savedToken) return;
    // Cached count first, then the provider's own stats if it has an endpoint for them.
    provider.aliases
      .getValue()
      .then((c) => setStats((prev) => (prev.length ? prev : [{ label: 'Aliases', period: 'Cached', value: c.aliases.length }])));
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
    await provider.token.setValue(token.trim());
    onSaved();
  }

  async function remove() {
    if (!confirm(`Remove ${provider.name}? Its API key will be deleted.`)) return;
    await provider.aliases.removeValue();
    await provider.token.setValue(null);
    onRemoved();
  }

  return (
    <main>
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
            autoFocus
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
          <button>Save</button>
        </div>
      </form>
      {check && <p role={check.ok ? 'status' : 'alert'}>{check.message}</p>}
      {savedToken && (
        <button className="danger" onClick={remove}>
          Remove {provider.name}
        </button>
      )}
    </main>
  );
}

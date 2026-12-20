import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { PROVIDERS, type AliasCache, type Provider } from '@/providers';
import { refreshAll } from '@/providers/refresh';
import type { Alias, Stat } from '@/providers/types';

type Connected = { provider: Provider; token: string };
type View = { name: 'home' } | { name: 'settings' } | { name: 'pick' } | { name: 'key'; provider: Provider };

export default function App() {
  const [connected, setConnected] = useState<Connected[] | undefined>();
  const [view, setView] = useState<View>({ name: 'home' });

  useEffect(() => {
    const load = async () => {
      const tokens = await Promise.all(PROVIDERS.map((p) => p.token.getValue()));
      setConnected(PROVIDERS.flatMap((provider, i) => (tokens[i] ? [{ provider, token: tokens[i] }] : [])));
    };
    load();
    const unwatch = PROVIDERS.map((p) => p.token.watch(load));
    return () => unwatch.forEach((u) => u());
  }, []);

  if (!connected) return null;
  const home = () => setView({ name: 'home' });

  if (view.name === 'key') {
    const savedToken = connected.find((c) => c.provider === view.provider)?.token;
    const back = () => setView(savedToken ? { name: 'settings' } : { name: 'pick' });
    return (
      <ProviderSettings
        provider={view.provider}
        savedToken={savedToken}
        onBack={back}
        onSaved={savedToken ? back : home}
        onRemoved={() => setView({ name: 'settings' })}
      />
    );
  }
  if (view.name === 'pick' || connected.length === 0) {
    return (
      <PickProvider
        exclude={connected.map((c) => c.provider)}
        onBack={connected.length ? () => setView({ name: 'settings' }) : undefined}
        onPick={(provider) => setView({ name: 'key', provider })}
      />
    );
  }
  if (view.name === 'settings') {
    return (
      <Settings
        connected={connected}
        onBack={home}
        onAdd={() => setView({ name: 'pick' })}
        onEdit={(provider) => setView({ name: 'key', provider })}
      />
    );
  }
  return <Home connected={connected} onSettings={() => setView({ name: 'settings' })} />;
}

function Header({ title, onBack, right }: { title: string; onBack?: () => void; right?: ReactNode }) {
  return (
    <header>
      {onBack && (
        <button className="icon" onClick={onBack} aria-label="Back">
          ←
        </button>
      )}
      <h1>{title}</h1>
      {right}
    </header>
  );
}

function PickProvider({
  exclude,
  onBack,
  onPick,
}: {
  exclude: Provider[];
  onBack?: () => void;
  onPick: (p: Provider) => void;
}) {
  const options = PROVIDERS.filter((p) => !exclude.includes(p));
  return (
    <main>
      <Header title="Add a provider" onBack={onBack} />
      <p>Which provider do you want to add?</p>
      <div className="stack">
        {options.map((p) => (
          <button key={p.id} onClick={() => onPick(p)} disabled={!p.createClient}>
            {p.name}
            {!p.createClient && <small> (coming soon)</small>}
          </button>
        ))}
      </div>
    </main>
  );
}

function ProviderSettings({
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

function Settings({
  connected,
  onBack,
  onAdd,
  onEdit,
}: {
  connected: Connected[];
  onBack: () => void;
  onAdd: () => void;
  onEdit: (p: Provider) => void;
}) {
  const [counts, setCounts] = useState<Record<string, number>>({});

  useEffect(() => {
    for (const { provider, token } of connected) {
      const client = provider.createClient!(token);
      if (client.stats) {
        // The provider's own total; the cache may still be filling.
        client.stats().then(
          (stats) => {
            const total = stats.find((s) => s.label === 'Aliases')?.value;
            if (total !== undefined) setCounts((prev) => ({ ...prev, [provider.id]: total }));
          },
          () => {},
        );
      } else {
        provider.aliases.getValue().then((c) => setCounts((prev) => ({ ...prev, [provider.id]: c.aliases.length })));
      }
    }
  }, [connected]);

  return (
    <main>
      <Header title="Settings" onBack={onBack} />
      <h2>Providers</h2>
      <ul>
        {connected.map(({ provider }) => (
          <li key={provider.id} className="row">
            <span>
              {provider.name}
              {counts[provider.id] !== undefined && (
                <small className="muted"> · {counts[provider.id]!.toLocaleString()} aliases</small>
              )}
            </span>
            <button className="icon" onClick={() => onEdit(provider)} aria-label={`${provider.name} settings`} title="Settings">
              ⚙
            </button>
          </li>
        ))}
      </ul>
      {connected.length < PROVIDERS.length && <button onClick={onAdd}>+ Add provider</button>}
    </main>
  );
}

type ProviderAlias = Alias & { provider: Provider };

async function activeTabOrigin() {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  const url = tab?.url ? new URL(tab.url) : null;
  return url?.protocol.startsWith('http') ? url.origin : '';
}

function Home({ connected, onSettings }: { connected: Connected[]; onSettings: () => void }) {
  const [byProvider, setByProvider] = useState<Record<string, Alias[]>>({});
  const [errors, setErrors] = useState<string[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [creating, setCreating] = useState(false);
  const [status, setStatus] = useState('');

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

  const aliases: ProviderAlias[] = connected.flatMap(({ provider }) =>
    (byProvider[provider.id] ?? []).map((a) => ({ ...a, provider })),
  );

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
      <ul>
        {aliases.map((a) => (
          <li key={`${a.provider.id}:${a.id}`}>
            <button className="link" onClick={() => copy(a.email)} title="Copy">
              {a.email}
            </button>
            <small>
              {a.description || a.forDomain}
              {connected.length > 1 && ` · ${a.provider.name}`}
            </small>
          </li>
        ))}
      </ul>
    </main>
  );
}

function CreateAlias({
  connected,
  onCancel,
  onCreated,
}: {
  connected: Connected[];
  onCancel: () => void;
  onCreated: (alias: ProviderAlias) => void;
}) {
  const [providerId, setProviderId] = useState(connected[0]!.provider.id);
  const [forDomain, setForDomain] = useState('');
  const [description, setDescription] = useState('');
  const [prefix, setPrefix] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    activeTabOrigin().then((origin) => {
      setForDomain(origin);
      setDescription(origin ? new URL(origin).hostname : '');
    });
  }, []);

  async function create(e: FormEvent) {
    e.preventDefault();
    const { provider, token } = connected.find((c) => c.provider.id === providerId)!;
    setBusy(true);
    setError('');
    try {
      const alias = await provider.createClient!(token).create({ description, forDomain, prefix: prefix || undefined });
      onCreated({ ...alias, provider });
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={create}>
      {connected.length > 1 && (
        <label>
          Provider
          <select value={providerId} onChange={(e) => setProviderId(e.target.value)}>
            {connected.map(({ provider }) => (
              <option key={provider.id} value={provider.id}>
                {provider.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        Description
        <input value={description} onChange={(e) => setDescription(e.target.value)} />
      </label>
      <label>
        Website
        <input value={forDomain} onChange={(e) => setForDomain(e.target.value)} placeholder="https://example.com" />
      </label>
      <label>
        Prefix (optional)
        <input value={prefix} onChange={(e) => setPrefix(e.target.value)} pattern="[a-z0-9_]{0,64}" />
      </label>
      {error && <p role="alert">{error}</p>}
      <div className="row">
        <button disabled={busy}>Create alias</button>
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

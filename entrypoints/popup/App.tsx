import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { PROVIDERS, type Provider } from '@/lib/providers';
import type { Alias } from '@/lib/types';

export default function App() {
  // Token per provider; undefined while loading.
  const [tokens, setTokens] = useState<(string | null)[] | undefined>();
  const [picked, setPicked] = useState<Provider | null>(null);

  useEffect(() => {
    const load = () => Promise.all(PROVIDERS.map((p) => p.token.getValue())).then(setTokens);
    load();
    const unwatch = PROVIDERS.map((p) => p.token.watch(load));
    return () => unwatch.forEach((u) => u());
  }, []);

  if (!tokens) return null;
  // ponytail: shows the first connected provider; add a switcher once a second provider works.
  const i = tokens.findIndex(Boolean);
  if (i >= 0) return <Aliases provider={PROVIDERS[i]!} token={tokens[i]!} />;
  if (picked) return <ApiKeyForm provider={picked} onBack={() => setPicked(null)} />;
  return <PickProvider onPick={setPicked} />;
}

function PickProvider({ onPick }: { onPick: (p: Provider) => void }) {
  return (
    <main>
      <h1>Email Aliases</h1>
      <p>Which provider do you want to add?</p>
      <div className="providers">
        {PROVIDERS.map((p) => (
          <button key={p.id} onClick={() => onPick(p)} disabled={!p.createClient}>
            {p.name}
            {!p.createClient && <small> (coming soon)</small>}
          </button>
        ))}
      </div>
    </main>
  );
}

function ApiKeyForm({ provider, onBack }: { provider: Provider; onBack: () => void }) {
  const [token, setToken] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await provider.createClient!(token.trim()).list();
      await provider.token.setValue(token.trim());
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main>
      <button className="link" onClick={onBack}>
        ← Back
      </button>
      <h1>Add {provider.name}</h1>
      <form onSubmit={save}>
        <label>
          API key
          <input type="password" value={token} onChange={(e) => setToken(e.target.value)} required autoFocus />
        </label>
        <small>{provider.tokenHelp}</small>
        <button disabled={busy}>Save</button>
      </form>
      {error && <p role="alert">{error}</p>}
    </main>
  );
}

async function activeTabOrigin() {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  const url = tab?.url ? new URL(tab.url) : null;
  return url?.protocol.startsWith('http') ? url.origin : '';
}

function Aliases({ provider, token }: { provider: Provider; token: string }) {
  const client = useMemo(() => provider.createClient!(token), [provider, token]);
  const [aliases, setAliases] = useState<Alias[]>([]);
  const [forDomain, setForDomain] = useState('');
  const [description, setDescription] = useState('');
  const [prefix, setPrefix] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    activeTabOrigin().then((origin) => {
      setForDomain(origin);
      setDescription(origin ? new URL(origin).hostname : '');
    });
    client.list().then(setAliases, (e: Error) => setStatus(e.message));
  }, [client]);

  async function copy(email: string) {
    await navigator.clipboard.writeText(email);
    setStatus(`Copied ${email}`);
  }

  async function create(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const alias = await client.create({ description, forDomain, prefix: prefix || undefined });
      setAliases((list) => [alias, ...list]);
      await copy(alias.email);
    } catch (err) {
      setStatus((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main>
      <h1>{provider.name} aliases</h1>
      <form onSubmit={create}>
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
        <button disabled={busy}>Create alias</button>
      </form>
      {status && <p role="status">{status}</p>}
      <ul>
        {aliases.map((a) => (
          <li key={a.id}>
            <button className="link" onClick={() => copy(a.email)} title="Copy">
              {a.email}
            </button>
            <small>{a.description || a.forDomain}</small>
          </li>
        ))}
      </ul>
      <button onClick={() => provider.token.setValue(null)}>Disconnect</button>
    </main>
  );
}

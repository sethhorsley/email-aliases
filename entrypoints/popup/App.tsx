import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { createFastmailClient, fastmailToken } from '@/lib/fastmail';
import type { Alias } from '@/lib/types';

export default function App() {
  const [token, setToken] = useState<string | null | undefined>();

  useEffect(() => {
    fastmailToken.getValue().then(setToken);
    return fastmailToken.watch(setToken);
  }, []);

  if (token === undefined) return null;
  return token ? <Aliases token={token} /> : <Connect />;
}

function Connect() {
  const [token, setToken] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function saveToken(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await createFastmailClient(token.trim()).list();
      await fastmailToken.setValue(token.trim());
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main>
      <h1>Email Aliases</h1>
      <form onSubmit={saveToken}>
        <label>
          Fastmail API token
          <input type="password" value={token} onChange={(e) => setToken(e.target.value)} required />
        </label>
        <small>Create one in Fastmail's settings under API tokens, with the Masked Email scope.</small>
        <button disabled={busy}>Save token</button>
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

function Aliases({ token }: { token: string }) {
  const client = useMemo(() => createFastmailClient(token), [token]);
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
      <h1>Email Aliases</h1>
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
      <button onClick={() => fastmailToken.setValue(null)}>Disconnect</button>
    </main>
  );
}

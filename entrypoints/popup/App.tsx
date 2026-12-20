import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { createFastmailClient, fastmailAuth, type FastmailAuth } from '@/lib/fastmail';
import { getFastmailToken, oauthError } from '@/lib/fastmail-oauth';
import type { Alias } from '@/lib/types';

export default function App() {
  const [auth, setAuth] = useState<FastmailAuth | null | undefined>();

  useEffect(() => {
    fastmailAuth.getValue().then(setAuth);
    return fastmailAuth.watch(setAuth);
  }, []);

  if (auth === undefined) return null;
  return auth ? <Aliases /> : <Connect />;
}

function Connect() {
  const [token, setToken] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Errors from the background half of the OAuth flow, which finishes after the popup closed.
  useEffect(() => {
    oauthError.getValue().then((e) => e && setError(e));
    return oauthError.watch((e) => e && setError(e));
  }, []);

  async function signIn() {
    setError('');
    // Opening the consent tab closes the popup; the background finishes the flow.
    const res = await browser.runtime.sendMessage('fastmail:oauth');
    if (res?.error) setError(res.error);
  }

  async function saveToken(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await createFastmailClient(async () => token.trim()).list();
      await fastmailAuth.setValue({ kind: 'token', token: token.trim() });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main>
      <h1>Email Aliases</h1>
      <button onClick={signIn}>Sign in with Fastmail</button>
      <form onSubmit={saveToken}>
        <label>
          Or paste an API token (Masked Email scope)
          <input type="password" value={token} onChange={(e) => setToken(e.target.value)} required />
        </label>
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

function Aliases() {
  const client = useMemo(() => createFastmailClient(getFastmailToken), []);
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
      <button onClick={() => fastmailAuth.setValue(null)}>Disconnect</button>
    </main>
  );
}

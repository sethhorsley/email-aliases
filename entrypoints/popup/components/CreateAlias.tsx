import { useEffect, useState, type FormEvent } from 'react';
import type { Connected, ProviderAlias } from '../types';

async function activeTabOrigin() {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  const url = tab?.url ? new URL(tab.url) : null;
  return url?.protocol.startsWith('http') ? url.origin : '';
}

export function CreateAlias({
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
      const raw = await provider.createClient!(token).create({ description, forDomain, prefix: prefix || undefined });
      const cache = await provider.aliases.getValue();
      await provider.aliases.setValue({ ...cache, raw: [raw, ...cache.raw] });
      onCreated({ ...provider.toAlias!(raw), provider });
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

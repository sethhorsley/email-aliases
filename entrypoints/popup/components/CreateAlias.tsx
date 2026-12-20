import { useEffect, useState, type FormEvent } from 'react';
import type { Provider } from '@/lib/providers';
import type { AliasDomain } from '@/lib/types';
import type { Connected, ProviderAlias } from '../types';

type DomainOption = AliasDomain & { key: string; provider: Provider; token: string };

async function activeTabOrigin() {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  const url = tab?.url ? new URL(tab.url) : null;
  return url?.protocol.startsWith('http') ? url.origin : '';
}

const hostOf = (origin: string) => (origin ? new URL(origin).hostname.replace(/^www\./, '') : '');

/** The provider's own list, or for providers that pick the domain themselves (Fastmail), one entry
 * whose domain is filled in at render time from their newest alias. */
async function domainsFor({ provider, token }: Connected): Promise<DomainOption[]> {
  const client = provider.createClient!(token);
  const domains: AliasDomain[] = client.domains ? await client.domains() : [{ value: '', domain: '', hint: '+random' }];
  return domains.map((d) => ({ ...d, key: `${provider.id}:${d.value}`, provider, token }));
}

export function CreateAlias({
  connected,
  aliases,
  onCreated,
}: {
  connected: Connected[];
  /** Current alias list, used to show the domain for providers that choose it themselves. */
  aliases: ProviderAlias[];
  onCreated: (alias: ProviderAlias) => void;
}) {
  const domainLabel = (o: DomainOption) => {
    const domain =
      o.domain ||
      aliases
        .filter((a) => a.provider === o.provider)
        .reduce<ProviderAlias | undefined>((newest, a) => (!newest || a.createdAt > newest.createdAt ? a : newest), undefined)
        ?.email.split('@')[1] ||
      o.provider.name;
    return o.hint ? `${domain} (${o.hint})` : domain;
  };
  const [options, setOptions] = useState<DomainOption[]>([]);
  const [selected, setSelected] = useState('');
  const [prefix, setPrefix] = useState('');
  const [origin, setOrigin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    activeTabOrigin().then((o) => {
      setOrigin(o);
      // Prefill with the site's host unless the user already started typing.
      setPrefix((p) => p || hostOf(o));
    });
    Promise.allSettled(connected.map(domainsFor)).then((results) => {
      const all = results.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
      setOptions(all);
      setSelected((current) => current || all[0]?.key || '');
    });
  }, [connected]);

  const option = options.find((o) => o.key === selected);

  async function create(e: FormEvent) {
    e.preventDefault();
    if (!option) return;
    const { provider, token } = option;
    setBusy(true);
    setError('');
    try {
      const raw = await provider.createClient!(token).create({
        prefix: prefix || undefined,
        domain: option.value || undefined,
        forDomain: origin,
        description: hostOf(origin),
      });
      const cache = await provider.aliases.getValue();
      await provider.aliases.setValue({ ...cache, raw: [raw, ...cache.raw] });
      setPrefix('');
      onCreated({ ...provider.toAlias!(raw), provider });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={create} className="create">
      <div className="address-field">
        <input
          value={prefix}
          onChange={(e) => setPrefix(e.target.value.toLowerCase())}
          placeholder="prefix"
          aria-label="Alias prefix"
          pattern="[a-z0-9._-]{0,64}"
          // A chosen domain needs a prefix; without one, SimpleLogin makes a random alias elsewhere.
          required={!!option?.value}
        />
        <span className="at">@</span>
        <select value={selected} onChange={(e) => setSelected(e.target.value)} aria-label="Domain" title={option && domainLabel(option)}>
          {options.length === 0 && <option value="">Loading…</option>}
          {connected.map(({ provider }) => {
            const own = options.filter((o) => o.provider === provider);
            return (
              own.length > 0 && (
                <optgroup key={provider.id} label={provider.name}>
                  {own.map((o) => (
                    <option key={o.key} value={o.key}>
                      {domainLabel(o)}
                    </option>
                  ))}
                </optgroup>
              )
            );
          })}
        </select>
      </div>
      <button className="primary" disabled={busy || !selected}>
        {busy ? 'Creating…' : 'Create alias'}
      </button>
      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

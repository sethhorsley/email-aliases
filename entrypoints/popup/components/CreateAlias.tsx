import { storage } from 'wxt/utils/storage';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Provider } from '@/lib/providers';
import { maxPrefixLength, randomPrefix, siteName } from '@/lib/prefix';
import { ResetIcon, ShuffleIcon } from './icons';
import {
  Combobox,
  ComboboxCollection,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxInput,
  ComboboxItem,
  ComboboxLabel,
  ComboboxList,
  ComboboxSeparator,
} from '@/components/ui/combobox';
import type { AliasDomain } from '@/lib/types';
import type { Connected, ProviderAlias } from '../types';

type DomainOption = AliasDomain & {
  key: string;
  provider: Provider;
  token: string;
  /** Added to the end of the prefix, e.g. ".x7k2p", when the provider's addRandom setting is on. */
  random: string;
};

// Same shape as SimpleLogin's and Fastmail's.
const randomEnding = () => `.${randomPrefix(5)}`;

async function activeTabOrigin() {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  const url = tab?.url ? new URL(tab.url) : null;
  return url?.protocol.startsWith('http') ? url.origin : '';
}


// ponytail: keyed by position in the dropdown, so it drifts if a provider's domain list changes order.
const lastSelected = storage.defineItem<string>('local:last_selected_domain', { fallback: '' });

// SimpleLogin's signed suffixes are valid for 10 minutes; reload a little before that.
const DOMAINS_TTL_MS = 9 * 60_000;

/** The provider's own list, or for providers that pick the domain themselves (Fastmail), one entry
 * whose suffix is filled in from the domain their last create used (their API doesn't expose it).
 * Keys are positional so a reload (new random words) keeps the selection. */
async function domainsFor({ provider, token }: Connected): Promise<DomainOption[]> {
  const client = provider.createClient!(token);
  const domains: AliasDomain[] = client.domains ? await client.domains() : [{ value: '', suffix: '' }];
  const addRandom = !!provider.canAddRandom && (await provider.addRandom.getValue());
  return domains.map((d, i) => ({ ...d, key: `${provider.id}:${i}`, provider, token, random: addRandom ? randomEnding() : '' }));
}

export function CreateAlias({
  connected,
  onCreated,
}: {
  connected: Connected[];
  onCreated: (alias: ProviderAlias) => void;
}) {
  const [lastDomains, setLastDomains] = useState<Record<string, string>>({});
  // Fastmail adds "." + random characters, like "grafana.xkxzp@statecert.com".
  const suffixOf = (o: DomainOption) => (o.suffix && o.random + o.suffix) || `.xxxxx@${lastDomains[o.provider.id] ?? `(${o.provider.name} domain)`}`;
  const [options, setOptions] = useState<DomainOption[]>([]);
  const [selected, setSelected] = useState('');
  const [prefix, setPrefix] = useState('');
  /** Text typed in the open domain list; null while it's closed. */
  const [query, setQuery] = useState<string | null>(null);
  const [origin, setOrigin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const createButton = useRef<HTMLButtonElement>(null);
  const ready = !!selected;

  // Open the popup, press Enter: focus Create once it's enabled, unless the user is already in a field.
  // Not refocused after a create, so a second Enter can't make another alias by accident.
  useEffect(() => {
    if (ready && document.activeElement === document.body) createButton.current?.focus();
  }, [ready]);

  useEffect(() => {
    for (const { provider } of connected) {
      provider.lastDomain.getValue().then((d) => d && setLastDomains((prev) => ({ ...prev, [provider.id]: d })));
    }
    activeTabOrigin().then((o) => {
      setOrigin(o);
      // Prefill with the site's host unless the user already started typing.
      setPrefix((p) => p || (o ? siteName(new URL(o).hostname) : ''));
    });
    const loadDomains = () =>
      Promise.allSettled(connected.map(domainsFor)).then((results) => {
        const all = results.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
        setOptions(all);
        lastSelected.getValue().then((saved) =>
          setSelected((current) => [current, saved].find((k) => all.some((o) => o.key === k)) ?? all[0]?.key ?? ''),
        );
      });
    loadDomains();
    const timer = setInterval(loadDomains, DOMAINS_TTL_MS);
    return () => clearInterval(timer);
  }, [connected]);

  const option = options.find((o) => o.key === selected);
  const selectedSuffix = option ? suffixOf(option) : '';
  const maxLength = option ? maxPrefixLength(suffixOf(option)) : 64;
  // A long site name, or switching to a longer domain, can't push the address past the limit.
  useEffect(() => setPrefix((p) => p.slice(0, maxLength)), [maxLength, prefix]);

  /** random: no prefix and no chosen domain, so the provider generates the whole address. */
  async function create(e: FormEvent | null, random = false) {
    e?.preventDefault();
    if (!option) return;
    const { provider, token } = option;
    setBusy(true);
    setError('');
    try {
      const raw = await provider.createClient!(token).create({
        prefix: random || !prefix ? undefined : prefix + option.random,
        domain: random ? undefined : option.value || undefined,
        // Site goes in forDomain only; Fastmail's docs say description is for user-written text.
        forDomain: origin,
      });
      const cache = await provider.aliases.getValue();
      await provider.aliases.setValue({ ...cache, raw: [raw, ...cache.raw] });
      const alias = provider.toAlias!(raw);
      if (!option.value) {
        const domain = alias.email.split('@')[1]!;
        await provider.lastDomain.setValue(domain);
        setLastDomains((prev) => ({ ...prev, [provider.id]: domain }));
      }
      if (!random) setPrefix('');
      // Fresh characters for the next one.
      setOptions((prev) => prev.map((o) => (o.random ? { ...o, random: randomEnding() } : o)));
      onCreated({ ...alias, provider });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const site = origin ? siteName(new URL(origin).hostname).slice(0, maxLength) : '';
  // One group per provider + group, in the provider's own order.
  const groupOf = (o: DomainOption) => (o.group ? `${o.provider.name} · ${o.group}` : o.provider.name);
  const groups = [...new Set(options.map(groupOf))].map((value) => ({ value, items: options.filter((o) => groupOf(o) === value) }));
  const shownPrefix = option?.provider.normalizePrefix?.(prefix) ?? prefix;

  return (
    <form onSubmit={create} className="create">
      <div className="address-field">
        <input
          value={prefix}
          onChange={(e) => setPrefix(e.target.value.toLowerCase().slice(0, maxLength))}
          maxLength={maxLength}
          placeholder="prefix"
          aria-label="Alias prefix"
          pattern={`[a-z0-9._-]{0,${maxLength}}`}
          // A chosen domain needs a prefix; without one, SimpleLogin makes a random alias elsewhere.
          required={!!option?.value}
        />
        {site && prefix !== site && (
          <button
            type="button"
            className="icon-btn shuffle"
            onClick={() => setPrefix(site)}
            aria-label={`Use site name (${site})`}
            title={`Use site name (${site})`}
          >
            <ResetIcon />
          </button>
        )}
        <button
          type="button"
          className="icon-btn shuffle"
          onClick={() => setPrefix(randomPrefix(Math.min(8, maxLength)))}
          aria-label="Random prefix"
          title="Random prefix"
        >
          <ShuffleIcon />
        </button>
        <Combobox
          items={groups}
          value={option ?? null}
          onValueChange={(o: DomainOption | null) => {
            if (!o) return;
            setSelected(o.key);
            lastSelected.setValue(o.key);
          }}
          itemToStringLabel={(o: DomainOption) => suffixOf(o)}
          isItemEqualToValue={(a: DomainOption, b: DomainOption) => a.key === b.key}
          // Open: an empty search box. Closed: the selected domain.
          inputValue={query ?? selectedSuffix}
          onInputValueChange={(text, { reason }) => {
            // Typing while closed opens the list; search for what was typed, not the domain plus it.
            if (reason === 'input-change') setQuery(query === null ? text.replace(selectedSuffix, '') : text);
          }}
          onOpenChange={(open, { reason }) => {
            if (!open) setQuery(null);
            else if (reason !== 'input-change') setQuery('');
          }}
          autoHighlight
        >
          <ComboboxInput
            className="suffix-combobox"
            // Inputs can't size to their text in every browser (no field-sizing in Firefox), so size it here.
            style={{ width: `calc(${option ? suffixOf(option).length : 8}ch + 28px)` }}
            placeholder={options.length ? 'Search…' : 'Loading…'}
            aria-label="Suffix"
            title={option && suffixOf(option)}
          />
          <ComboboxContent className="min-w-64">
            <ComboboxEmpty>No domains found.</ComboboxEmpty>
            <ComboboxList>
              {(group: (typeof groups)[number], index: number) => (
                <ComboboxGroup key={group.value} items={group.items}>
                  <ComboboxLabel>{group.value}</ComboboxLabel>
                  <ComboboxCollection>
                    {(o: DomainOption) => (
                      <ComboboxItem key={o.key} value={o}>
                        {suffixOf(o)}
                      </ComboboxItem>
                    )}
                  </ComboboxCollection>
                  {index < groups.length - 1 && <ComboboxSeparator />}
                </ComboboxGroup>
              )}
            </ComboboxList>
          </ComboboxContent>
        </Combobox>
      </div>
      {option && (
        <p className="preview truncate" title={`${shownPrefix}${suffixOf(option)}`}>
          You're about to create{' '}
          <strong>
            {shownPrefix || (option.value ? '' : 'random')}
            {suffixOf(option)}
          </strong>
          {!option.suffix && <span className="muted"> ({option.provider.name} picks the x's)</span>}
        </p>
      )}
      {/* Providers that pick the domain (Fastmail) can also generate the whole address.
          type="button": skips the form's prefix validation. */}
      {option && !option.suffix && (
        <button type="button" className="link-btn random-address" disabled={busy} onClick={() => create(null, true)}>
          <ShuffleIcon />
          Generate a random {option.provider.name} address
        </button>
      )}
      <button ref={createButton} className="primary" disabled={busy || !ready}>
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

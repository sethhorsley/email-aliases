import { storage } from 'wxt/utils/storage';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { DomainCache, Provider } from '@/lib/providers';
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
import type { Connected } from '../types';

type DomainOption = AliasDomain & { key: string; provider: Provider };

// Same shape as SimpleLogin's and Fastmail's.
const randomEnding = () => `.${randomPrefix(5)}`;

async function activeTabOrigin() {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  const url = tab?.url ? new URL(tab.url) : null;
  return url?.protocol.startsWith('http') ? url.origin : '';
}

const lastSelected = storage.defineItem<string>('local:last_selected_domain', { fallback: '' });

// SimpleLogin's signed suffixes are valid for 10 minutes; refetch a little before that.
const DOMAINS_TTL_MS = 9 * 60_000;
const isStale = (cache?: DomainCache) => !cache || Date.now() - cache.fetchedAt > DOMAINS_TTL_MS;

// Providers that pick the domain themselves (Fastmail) get one entry; its suffix is filled in from
// the domain their last create used (their API doesn't expose it).
const PROVIDER_PICKS: DomainCache = { domains: [{ value: '', suffix: '' }], fetchedAt: Infinity };

/** Which domain a suffix is, whatever its random word: ".uzfdv@a.com" → ".@a.com". */
const domainKey = (provider: Provider, d: AliasDomain) => `${provider.id}:${d.suffix.replace(/^\..*@/, '.@')}`;

export function CreateAlias({
  connected,
  onCreate,
}: {
  connected: Connected[];
  /** Called as soon as creating starts, with the address to come. */
  onCreate: (email: Promise<string>) => void;
}) {
  const [lastDomains, setLastDomains] = useState<Record<string, string>>({});
  const [hideShared, setHideShared] = useState<Record<string, boolean>>({});
  const [addRandom, setAddRandom] = useState<Record<string, boolean>>({});
  /** Each domain's random ending, made when first shown and kept until the next create. */
  const [endings, setEndings] = useState<Record<string, string>>({});
  /** What the extension itself adds to the end of a prefix, e.g. ".x7k2p" (the provider's addRandom setting). */
  const randomOf = (o: DomainOption) => (addRandom[o.provider.id] ? (endings[o.key] ??= randomEnding()) : '');
  // Fastmail adds "." + random characters, like "grafana.xkxzp@example.net".
  const suffixOf = (o: DomainOption) => (o.suffix && randomOf(o) + o.suffix) || `.xxxxx@${lastDomains[o.provider.id] ?? `(${o.provider.name} domain)`}`;
  const [domains, setDomains] = useState<Record<string, DomainCache>>({});
  /** Until every provider's domains are known (or failed to load). */
  const [loading, setLoading] = useState(true);
  const fetching = useRef<Record<string, Promise<DomainCache>>>({});
  const [selected, setSelected] = useState('');
  const [prefix, setPrefix] = useState('');
  /** Text typed in the open domain list; null while it's closed. */
  const [query, setQuery] = useState<string | null>(null);
  const [origin, setOrigin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const createButton = useRef<HTMLButtonElement>(null);
  const options: DomainOption[] = connected.flatMap(({ provider }) =>
    (domains[provider.id]?.domains ?? [])
      .filter((d) => !hideShared[provider.id] || d.group !== provider.sharedDomains)
      .map((d) => ({ ...d, key: domainKey(provider, d), provider })),
  );
  // While loading, don't fall back to another domain: Enter would create the alias there.
  const option = options.find((o) => o.key === selected) ?? (loading ? undefined : options[0]);
  const ready = !!option;

  // Open the popup, press Enter: focus Create once it's enabled, unless the user is already in a field.
  // Not refocused after a create, so a second Enter can't make another alias by accident.
  useEffect(() => {
    if (ready && document.activeElement === document.body) createButton.current?.focus();
  }, [ready]);

  /** Fetches and saves a provider's domains; callers at the same time share one request. */
  function fetchDomains({ provider, token }: Connected): Promise<DomainCache> {
    return (fetching.current[provider.id] ??= (async () => {
      const cache = { fetchedAt: Date.now(), domains: await provider.createClient!(token).domains!() };
      await provider.domains.setValue(cache);
      setDomains((prev) => ({ ...prev, [provider.id]: cache }));
      return cache;
    })().finally(() => delete fetching.current[provider.id]));
  }

  useEffect(() => {
    let current = true;
    const known: Record<string, DomainCache> = {};
    // Everything saved, in one go, so the form is complete the first time it's drawn.
    async function showSaved() {
      const [saved, tabOrigin, ...perProvider] = await Promise.all([
        lastSelected.getValue(),
        activeTabOrigin(),
        ...connected.map(async ({ provider, token }) => {
          const [cache, last, random, hide] = await Promise.all([
            provider.createClient!(token).domains ? provider.domains.getValue() : PROVIDER_PICKS,
            provider.lastDomain.getValue(),
            !!provider.canAddRandom && provider.addRandom.getValue(),
            !!provider.sharedDomains && provider.hideShared.getValue(),
          ]);
          return { id: provider.id, cache, last, random, hide };
        }),
      ]);
      if (!current) return;
      for (const p of perProvider) if (p.cache) known[p.id] = p.cache;
      setDomains({ ...known });
      if (perProvider.every((p) => p.cache)) setLoading(false);
      setLastDomains(Object.fromEntries(perProvider.flatMap((p) => (p.last ? [[p.id, p.last]] : []))));
      setAddRandom(Object.fromEntries(perProvider.map((p) => [p.id, p.random])));
      setHideShared(Object.fromEntries(perProvider.map((p) => [p.id, p.hide])));
      setSelected((s) => s || saved);
      setOrigin(tabOrigin);
      // Prefill with the site's host unless the user already started typing.
      setPrefix((p) => p || (tabOrigin ? siteName(new URL(tabOrigin).hostname) : ''));
    }
    const refreshStale = () =>
      Promise.allSettled(
        connected.filter(({ provider }) => isStale(known[provider.id])).map(async (c) => (known[c.provider.id] = await fetchDomains(c))),
      );
    showSaved()
      .then(refreshStale)
      .finally(() => current && setLoading(false));
    const timer = setInterval(refreshStale, 60_000);
    return () => {
      current = false;
      clearInterval(timer);
    };
  }, [connected]);

  const selectedSuffix = option ? suffixOf(option) : '';
  const maxLength = option ? maxPrefixLength(suffixOf(option)) : 64;
  // A long site name, or switching to a longer domain, can't push the address past the limit.
  useEffect(() => setPrefix((p) => p.slice(0, maxLength)), [maxLength, prefix]);

  /** random: no prefix and no chosen domain, so the provider generates the whole address. */
  function create(e: FormEvent | null, random = false) {
    e?.preventDefault();
    if (!option) return;
    setBusy(true);
    setError('');
    const email = createAlias(option, random);
    onCreate(email);
    email.catch((err: Error) => setError(err.message)).finally(() => setBusy(false));
  }

  async function createAlias(option: DomainOption, random: boolean): Promise<string> {
    const { provider, key } = option;
    const connection = connected.find((c) => c.provider === provider)!;
    const { token } = connection;
    let domain = option.value;
    if (!random && isStale(domains[provider.id])) {
      // Its signature may have expired; use the same domain from a fresh list.
      const fresh = (await fetchDomains(connection)).domains.find((d) => domainKey(provider, d) === key);
      if (!fresh) throw new Error(`${suffixOf(option)} is no longer available in ${provider.name}`);
      domain = fresh.value;
    }
    const raw = await provider.createClient!(token).create({
      prefix: random || !prefix ? undefined : prefix + randomOf(option),
      domain: random ? undefined : domain || undefined,
      // Site goes in forDomain only; Fastmail's docs say description is for user-written text.
      forDomain: origin,
    });
    const cache = await provider.aliases.getValue();
    await provider.aliases.setValue({ ...cache, raw: [raw, ...cache.raw] });
    const alias = provider.toAlias!(raw);
    if (!option.value) {
      const used = alias.email.split('@')[1]!;
      await provider.lastDomain.setValue(used);
      setLastDomains((prev) => ({ ...prev, [provider.id]: used }));
    }
    if (!random) setPrefix('');
    setEndings({}); // fresh characters for the next one
    return alias.email;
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
            placeholder={options.length ? 'Search…' : loading ? 'Loading…' : 'No domains'}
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

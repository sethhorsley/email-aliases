import { storage } from 'wxt/utils/storage';
import * as fastmail from '@/providers/fastmail';
import * as forwardemail from '@/providers/forwardemail';
import * as simplelogin from '@/providers/simplelogin';
import type { Alias, AliasDomain, CreateAliasInput, Stat } from './types';

/** Talks to one provider. Returns aliases exactly as the provider sends them. */
export type AliasClient<Raw> = {
  /** One cheap authenticated request, to validate a key. */
  check(): Promise<void>;
  /**
   * `onProgress` gets short human-readable updates during long fetches. With `cached`, a provider
   * may fetch only what changed and reuse the rest; without it, it fetches everything.
   */
  list(onProgress?: (progress: string) => void, cached?: Raw[]): Promise<Raw[]>;
  create(input: CreateAliasInput): Promise<Raw>;
  /** Turns delivery on or off; returns the alias as it now is. */
  setEnabled(alias: Raw, enabled: boolean): Promise<Raw>;
  setDescription(alias: Raw, description: string): Promise<Raw>;
  /** Soft delete, for providers that keep deleted aliases around (Fastmail); returns the alias as it now is. */
  softDelete?(alias: Raw): Promise<Raw>;
  /** The alias's page in the provider's own web app. */
  webUrl?(alias: Raw): Promise<string>;
  /** Removes the alias for good (as far as the provider allows). */
  delete(alias: Raw): Promise<void>;
  /** Domains create() can use. Providers without a choice leave this out. */
  domains?(): Promise<AliasDomain[]>;
  /** Provider-reported account stats, when the API has them. */
  stats?(): Promise<Stat[]>;
};

// Same storage as masked-email-manager: browser.storage.sync under "<provider>_api_token".
const apiToken = (key: string) => storage.defineItem<string | null>(`sync:${key}`, { fallback: null });

// Provider responses, stored whole and converted with toAlias on read, so showing another field
// never needs a refetch. Local: it can outgrow sync's quota.
export type AliasCache = { raw: unknown[]; fetchedAt: number };
const aliasCache = (id: string) =>
  storage.defineItem<AliasCache>(`local:${id}_raw_aliases`, { fallback: { raw: [], fetchedAt: 0 } });

/** The provider's domains(), kept so the create form can show them as soon as the popup opens. */
export type DomainCache = { domains: AliasDomain[]; fetchedAt: number };
const domainCache = (id: string) => storage.defineItem<DomainCache | null>(`local:${id}_domains`, { fallback: null });

// Written by whoever runs the refresh (normally the background) so any open popup can show it.
export type RefreshStatus =
  | { state: 'idle' }
  | { state: 'refreshing'; startedAt: number; progress?: string }
  | { state: 'error'; error: string; at: number };
// Local, not session: Safari on iOS rejects storage.session writes with "Exceeded storage quota".
// A "refreshing" left behind by a stopped background is reset by clearStaleStatuses.
const refreshStatus = (id: string) =>
  storage.defineItem<RefreshStatus>(`local:${id}_refresh_status`, { fallback: { state: 'idle' } });

// Every provider request in the last day, for the per-provider usage summary.
export type RequestLog = { at: number; status: number }[];
const DAY = 86_400_000;
const requestLog = (id: string) => storage.defineItem<RequestLog>(`local:${id}_request_log`, { fallback: [] });

// ponytail: serialized per context only; a popup and the background writing in the same instant
// can drop an entry. Fine for a usage summary.
let logWrites = Promise.resolve();
function logRequest(log: ReturnType<typeof requestLog>, status: number) {
  const at = Date.now();
  logWrites = logWrites
    .then(async () => log.setValue([...(await log.getValue()).filter((e) => at - e.at < DAY), { at, status }]))
    .catch(() => {});
}

export function summarizeRequests(log: RequestLog, now = Date.now()) {
  const within = (ms: number) => log.filter((e) => now - e.at < ms);
  return {
    lastMinute: within(60_000).length,
    lastHour: within(3_600_000).length,
    lastDay: within(DAY).length,
    rateLimitedLastDay: within(DAY).filter((e) => e.status === 429).length,
  };
}

type ProviderDef<Raw> = {
  id: string;
  name: string;
  /** Provider's own favicon, bundled in public/providers/. */
  icon: string;
  tokenHelp: string;
  tokenUrl?: string;
  /** Undefined until the provider is implemented. */
  createClient?: (token: string, onResponse?: (status: number) => void) => AliasClient<Raw>;
  toAlias?: (raw: Raw) => Alias;
  /** How the provider will rewrite a typed prefix, for the "about to create" preview. */
  normalizePrefix?: (prefix: string) => string;
  /** Adds no random characters itself, so offer a setting for the extension to add them. */
  canAddRandom?: boolean;
  /** AliasDomain.group of the provider's own shared domains, which a setting can hide. */
  sharedDomains?: string;
};

const provider = <Raw>(def: ProviderDef<Raw>) => {
  const requests = requestLog(def.id);
  return {
    ...(def as ProviderDef<any>),
    // Every client logs its requests, whoever creates it.
    createClient: def.createClient && ((token: string) => def.createClient!(token, (status) => logRequest(requests, status))),
    token: apiToken(`${def.id}_api_token`),
    aliases: aliasCache(def.id),
    domains: domainCache(def.id),
    refreshStatus: refreshStatus(def.id),
    requests,
    /** Setting for canAddRandom providers: end new prefixes with "." and random characters. */
    addRandom: storage.defineItem<boolean>(`sync:${def.id}_add_random`, { fallback: false }),
    /** Setting for sharedDomains providers: leave those out of the create form. */
    hideShared: storage.defineItem<boolean>(`sync:${def.id}_hide_shared_domains`, { fallback: false }),
    /** For providers that pick the domain themselves (Fastmail): the one their last create used. */
    lastDomain: storage.defineItem<string | null>(`local:${def.id}_last_domain`, { fallback: null }),
  };
};

export type Provider = ReturnType<typeof provider>;

export const PROVIDERS: Provider[] = [
  provider({
    id: 'fastmail',
    icon: '/providers/fastmail.svg',
    name: 'Fastmail',
    // Fastmail doesn't grant the Masked Email scope to self-registered OAuth clients, so OAuth
    // needs a manual partner registration (partnerships@fastmailteam.com).
    tokenHelp: "Create one in Fastmail's settings under API tokens, with the Masked Email scope.",
    createClient: fastmail.createFastmailClient,
    toAlias: fastmail.toAlias,
    normalizePrefix: fastmail.toEmailPrefix,
  }),
  provider({
    id: 'simplelogin',
    icon: '/providers/simplelogin.png',
    name: 'SimpleLogin',
    tokenHelp: 'Create one in SimpleLogin under API Keys.',
    tokenUrl: 'https://app.simplelogin.io/dashboard/api_key',
    createClient: simplelogin.createSimpleLoginClient,
    toAlias: simplelogin.toAlias,
    sharedDomains: simplelogin.SHARED_DOMAINS,
  }),
  provider({
    id: 'forwardemail',
    icon: '/providers/forwardemail.svg',
    name: 'Forward Email',
    tokenHelp: 'Create one in Forward Email under My Account → Security. Only domains on a paid plan have aliases in its API.',
    tokenUrl: 'https://forwardemail.net/my-account/security',
    createClient: forwardemail.createForwardEmailClient,
    toAlias: forwardemail.toAlias,
    canAddRandom: true,
  }),
];

export const cachedAliases = (provider: Provider, cache: AliasCache) => cache.raw.map((r) => provider.toAlias!(r));

/** Live aliases (soft-deleted ones excluded), for counts. */
export const liveCount = (provider: Provider, cache: AliasCache) => cachedAliases(provider, cache).filter((a) => !a.deleted).length;

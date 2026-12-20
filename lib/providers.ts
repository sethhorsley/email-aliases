import { storage } from 'wxt/utils/storage';
import * as fastmail from '@/providers/fastmail';
import * as simplelogin from '@/providers/simplelogin';
import type { Alias, AliasDomain, CreateAliasInput, Stat } from './types';

/** Talks to one provider. Returns aliases exactly as the provider sends them. */
export type AliasClient<Raw> = {
  /** One cheap authenticated request, to validate a key. */
  check(): Promise<void>;
  /** `onProgress` gets short human-readable updates during long fetches. */
  list(onProgress?: (progress: string) => void): Promise<Raw[]>;
  create(input: CreateAliasInput): Promise<Raw>;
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

// Written by whoever runs the refresh (normally the background) so any open popup can show it.
export type RefreshStatus =
  | { state: 'idle' }
  | { state: 'refreshing'; startedAt: number; progress?: string }
  | { state: 'error'; error: string; at: number };
const refreshStatus = (id: string) =>
  storage.defineItem<RefreshStatus>(`session:${id}_refresh_status`, { fallback: { state: 'idle' } });

type ProviderDef<Raw> = {
  id: string;
  name: string;
  tokenHelp: string;
  tokenUrl?: string;
  /** Skip background refreshes within this long of the last one. */
  minRefreshMs: number;
  /** Undefined until the provider is implemented. */
  createClient?: (token: string) => AliasClient<Raw>;
  toAlias?: (raw: Raw) => Alias;
};

const provider = <Raw>(def: ProviderDef<Raw>) => ({
  ...(def as ProviderDef<any>),
  token: apiToken(`${def.id}_api_token`),
  aliases: aliasCache(def.id),
  refreshStatus: refreshStatus(def.id),
});

export type Provider = ReturnType<typeof provider>;

export const PROVIDERS: Provider[] = [
  provider({
    id: 'fastmail',
    name: 'Fastmail',
    // Fastmail doesn't grant the Masked Email scope to self-registered OAuth clients, so OAuth
    // needs a manual partner registration (partnerships@fastmailteam.com).
    tokenHelp: "Create one in Fastmail's settings under API tokens, with the Masked Email scope.",
    // One request per refresh, so refresh on every popup open.
    minRefreshMs: 0,
    createClient: fastmail.createFastmailClient,
    toAlias: fastmail.toAlias,
  }),
  provider({
    id: 'simplelogin',
    name: 'SimpleLogin',
    tokenHelp: 'Create one in SimpleLogin under API Keys.',
    tokenUrl: 'https://app.simplelogin.io/dashboard/api_key',
    // 20 aliases per request and 50 requests/minute: a full refresh is expensive.
    minRefreshMs: 5 * 60_000,
    createClient: simplelogin.createSimpleLoginClient,
    toAlias: simplelogin.toAlias,
  }),
  provider({
    id: 'forwardemail',
    name: 'Forward Email',
    tokenHelp: 'Create one in Forward Email under My Account → Security.',
    minRefreshMs: 0,
  }),
];

export const cachedAliases = (provider: Provider, cache: AliasCache) => cache.raw.map((r) => provider.toAlias!(r));

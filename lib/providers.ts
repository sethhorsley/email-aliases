import { storage } from 'wxt/utils/storage';
import { createFastmailClient } from '@/providers/fastmail';
import { createSimpleLoginClient } from '@/providers/simplelogin';
import type { Alias, CreateAliasInput, Stat } from './types';

export type AliasClient = {
  /** One cheap authenticated request, to validate a key. */
  check(): Promise<void>;
  list(): Promise<Alias[]>;
  create(input: CreateAliasInput): Promise<Alias>;
  /** Provider-reported account stats, when the API has them. */
  stats?(): Promise<Stat[]>;
};

// Same storage as masked-email-manager: browser.storage.sync under "<provider>_api_token".
const apiToken = (key: string) => storage.defineItem<string | null>(`sync:${key}`, { fallback: null });

// Last fetched list, shown instantly when the popup opens. Local: it can outgrow sync's quota.
export type AliasCache = { aliases: Alias[]; fetchedAt: number };
const aliasCache = (id: string) =>
  storage.defineItem<AliasCache>(`local:${id}_alias_cache`, { fallback: { aliases: [], fetchedAt: 0 } });

export const PROVIDERS = [
  {
    id: 'fastmail',
    name: 'Fastmail',
    // Fastmail doesn't grant the Masked Email scope to self-registered OAuth clients, so OAuth
    // needs a manual partner registration (partnerships@fastmailteam.com).
    tokenHelp: "Create one in Fastmail's settings under API tokens, with the Masked Email scope.",
    tokenUrl: undefined as string | undefined,
    token: apiToken('fastmail_api_token'),
    aliases: aliasCache('fastmail'),
    // One request per refresh, so refresh on every popup open.
    minRefreshMs: 0,
    createClient: createFastmailClient as ((token: string) => AliasClient) | undefined,
  },
  {
    id: 'simplelogin',
    name: 'SimpleLogin',
    tokenHelp: 'Create one in SimpleLogin under API Keys.',
    tokenUrl: 'https://app.simplelogin.io/dashboard/api_key',
    token: apiToken('simplelogin_api_token'),
    aliases: aliasCache('simplelogin'),
    // 20 aliases per request and 50 requests/minute: a full refresh is expensive.
    minRefreshMs: 5 * 60_000,
    createClient: createSimpleLoginClient,
  },
  {
    id: 'forwardemail',
    name: 'Forward Email',
    tokenHelp: 'Create one in Forward Email under My Account → Security.',
    tokenUrl: undefined,
    token: apiToken('forwardemail_api_token'),
    aliases: aliasCache('forwardemail'),
    minRefreshMs: 0,
    createClient: undefined,
  },
];

export type Provider = (typeof PROVIDERS)[number];

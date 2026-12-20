import { storage } from 'wxt/utils/storage';
import type { Alias, CreateAliasInput } from './types';

export const FASTMAIL_API = 'https://api.fastmail.com';
const JMAP_CORE = 'urn:ietf:params:jmap:core';
const MASKED_EMAIL = 'https://www.fastmail.com/dev/maskedemail';
const USING = [JMAP_CORE, MASKED_EMAIL];

export type FastmailAuth =
  | { kind: 'token'; token: string }
  | { kind: 'oauth'; clientId: string; accessToken: string; refreshToken: string; expiresAt: number };

// Local, not sync: OAuth refresh tokens rotate and are one-per-device.
export const fastmailAuth = storage.defineItem<FastmailAuth | null>('local:fastmailAuth', {
  fallback: null,
});

type MaskedEmail = {
  id: string;
  email: string;
  state: 'pending' | 'enabled' | 'disabled' | 'deleted';
  forDomain: string | null;
  description: string | null;
};

type Session = { apiUrl: string; accountId: string };

const toAlias = (m: MaskedEmail): Alias => ({
  id: m.id,
  email: m.email,
  description: m.description ?? '',
  forDomain: m.forDomain ?? '',
  enabled: m.state === 'enabled' || m.state === 'pending',
});

export function createFastmailClient(getToken: () => Promise<string>) {
  let session: Session | undefined;

  async function request(url: string, init: RequestInit = {}) {
    const res = await fetch(url, {
      ...init,
      headers: { Authorization: `Bearer ${await getToken()}`, 'Content-Type': 'application/json' },
    });
    if (!res.ok) throw new Error(`Fastmail ${res.status}: ${await res.text()}`);
    return res.json();
  }

  async function getSession(): Promise<Session> {
    if (session) return session;
    const s = await request(`${FASTMAIL_API}/jmap/session`);
    const accountId = s.primaryAccounts[MASKED_EMAIL] ?? s.primaryAccounts[JMAP_CORE];
    if (!accountId) throw new Error('This Fastmail account has no masked email access');
    return (session = { apiUrl: s.apiUrl, accountId });
  }

  async function call(method: string, args: Record<string, unknown>) {
    const { apiUrl, accountId } = await getSession();
    const body = await request(apiUrl, {
      method: 'POST',
      body: JSON.stringify({ using: USING, methodCalls: [[method, { accountId, ...args }, '0']] }),
    });
    const [name, result] = body.methodResponses[0];
    if (name === 'error') throw new Error(`Fastmail ${result.type}: ${result.description ?? ''}`);
    return result;
  }

  return {
    async list(): Promise<Alias[]> {
      const { list } = await call('MaskedEmail/get', { ids: null });
      return (list as MaskedEmail[]).filter((m) => m.state !== 'deleted').map(toAlias);
    },

    async create({ description, forDomain, prefix }: CreateAliasInput): Promise<Alias> {
      const { created, notCreated } = await call('MaskedEmail/set', {
        create: {
          new: { state: 'enabled', description, forDomain, ...(prefix && { emailPrefix: prefix }) },
        },
      });
      if (!created?.new) throw new Error(notCreated?.new?.description ?? 'Fastmail refused to create alias');
      return toAlias({ state: 'enabled', description: description ?? '', forDomain: forDomain ?? '', ...created.new });
    },
  };
}

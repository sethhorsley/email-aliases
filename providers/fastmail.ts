import type { Alias, CreateAliasInput } from '@/lib/types';

export const FASTMAIL_API = 'https://api.fastmail.com';
const JMAP_CORE = 'urn:ietf:params:jmap:core';
const MASKED_EMAIL = 'https://www.fastmail.com/dev/maskedemail';
const USING = [JMAP_CORE, MASKED_EMAIL];

/** As Fastmail returns it; cached whole. Only the fields we read are typed. */
export type MaskedEmail = {
  id: string;
  email: string;
  state: 'pending' | 'enabled' | 'disabled' | 'deleted';
  forDomain: string | null;
  description: string | null;
  createdAt?: string;
  lastMessageAt?: string | null;
  [field: string]: unknown;
};

type Session = { apiUrl: string; accountId: string };

export const toAlias = (m: MaskedEmail): Alias => ({
  id: m.id,
  email: m.email,
  description: m.description ?? '',
  forDomain: m.forDomain ?? '',
  enabled: m.state === 'enabled' || m.state === 'pending',
  deleted: m.state === 'deleted',
  createdAt: m.createdAt ? Date.parse(m.createdAt) : 0,
  lastActivityAt: m.lastMessageAt ? Date.parse(m.lastMessageAt) : undefined,
});

// Fastmail's emailPrefix allows only a-z, 0-9 and _, up to 64 chars; hosts like "shop.example.com" don't fit.
export const toEmailPrefix = (prefix: string) => prefix.toLowerCase().replace(/[^a-z0-9_]/g, '_').slice(0, 64);

export function createFastmailClient(token: string, onResponse?: (status: number) => void) {
  let session: Session | undefined;

  async function request(url: string, init: RequestInit = {}) {
    const res = await fetch(url, {
      ...init,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    });
    onResponse?.(res.status);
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

  async function update(id: string, patch: Partial<MaskedEmail>) {
    const { notUpdated } = await call('MaskedEmail/set', { update: { [id]: patch } });
    if (notUpdated?.[id]) throw new Error(`Fastmail: ${notUpdated[id].description ?? notUpdated[id].type}`);
  }

  return {
    async check() {
      await getSession();
    },

    // e.g. https://app.fastmail.com/settings/masked/masked-123456789?u=1a2b3c4d, where u is the
    // account id ("u1a2b3c4d") without its "u"; it picks the right login if several are signed in.
    async webUrl(m: MaskedEmail) {
      const { accountId } = await getSession();
      return `https://app.fastmail.com/settings/masked/${encodeURIComponent(m.id)}?u=${accountId.replace(/^u/, '')}`;
    },

    async setEnabled(m: MaskedEmail, enabled: boolean): Promise<MaskedEmail> {
      const state = enabled ? 'enabled' : 'disabled';
      await update(m.id, { state });
      return { ...m, state };
    },

    async setDescription(m: MaskedEmail, description: string): Promise<MaskedEmail> {
      await update(m.id, { description });
      return { ...m, description };
    },

    // Soft delete, like masked-email-manager's deleteEmail: mail bounces, the address stays listed.
    async softDelete(m: MaskedEmail): Promise<MaskedEmail> {
      await update(m.id, { state: 'deleted' });
      return { ...m, state: 'deleted' };
    },

    // Permanent: `destroy`, like masked-email-manager's permanentlyDeleteEmail.
    async delete(m: MaskedEmail) {
      const { notDestroyed } = await call('MaskedEmail/set', { destroy: [m.id] });
      const why = notDestroyed?.[m.id];
      if (why) throw new Error(`Fastmail: ${why.description ?? why.type}`);
    },

    async list(): Promise<MaskedEmail[]> {
      const { list } = await call('MaskedEmail/get', { ids: null });
      return list;
    },

    async create({ description, forDomain, prefix }: CreateAliasInput): Promise<MaskedEmail> {
      const { created, notCreated } = await call('MaskedEmail/set', {
        create: {
          new: { state: 'enabled', description, forDomain, ...(prefix && { emailPrefix: toEmailPrefix(prefix) }) },
        },
      });
      if (!created?.new) throw new Error(notCreated?.new?.description ?? 'Fastmail refused to create alias');
      // `created` holds only server-set fields; merge in what we sent.
      return {
        state: 'enabled',
        description: description ?? '',
        forDomain: forDomain ?? '',
        createdAt: new Date().toISOString(),
        ...created.new,
      };
    },
  };
}

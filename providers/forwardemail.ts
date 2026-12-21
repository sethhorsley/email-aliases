import { hostnameOf } from '@/lib/prefix';
import type { Alias, AliasDomain, CreateAliasInput } from '@/lib/types';

// API docs: https://forwardemail.net/en/email-api
// Response details come from its source: https://github.com/forwardemail/forwardemail.net
export const FORWARDEMAIL_API = 'https://api.forwardemail.net';
const WEB = 'https://forwardemail.net';
const PAGE_SIZE = 1000; // the API's maximum

/** As Forward Email returns it; cached whole. Only the fields we read are typed. */
export type ForwardEmailAlias = {
  id: string;
  /** The part before the @. */
  name: string;
  domain: { id: string; name: string };
  description?: string;
  labels?: string[];
  is_enabled: boolean;
  created_at: string;
  [field: string]: unknown;
};

type Domain = { id: string; name: string; plan: string };

export const toAlias = (a: ForwardEmailAlias): Alias => ({
  id: a.id,
  email: `${a.name}@${a.domain.name}`,
  description: a.description ?? '',
  forDomain: '',
  enabled: a.is_enabled,
  createdAt: Date.parse(a.created_at) || 0,
  lastActivityAt: null,
});

export function createForwardEmailClient(token: string, onResponse?: (status: number) => void) {
  async function send(path: string, method = 'GET', body?: object) {
    const res = await fetch(`${FORWARDEMAIL_API}${path}`, {
      method,
      // The key is the username, with an empty password.
      headers: { Authorization: `Basic ${btoa(`${token}:`)}`, 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    });
    onResponse?.(res.status);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`Forward Email ${res.status}: ${data.message ?? res.statusText}`);
    return { data, pages: Number(res.headers.get('X-Page-Count')) || 1 };
  }

  async function all<T>(path: string): Promise<T[]> {
    const items: T[] = [];
    for (let page = 1; ; page++) {
      const { data, pages } = await send(`${path}?limit=${PAGE_SIZE}&page=${page}`);
      items.push(...data);
      if (page >= pages) return items;
    }
  }

  // Free-plan domains keep their aliases in DNS records, and the API refuses alias calls for them.
  const paidDomains = async () => (await all<Domain>('/v1/domains')).filter((d) => d.plan !== 'free');

  const aliasPath = (a: ForwardEmailAlias) => `/v1/domains/${a.domain.id}/aliases/${a.id}`;

  /**
   * An update without description or labels clears them, so send back the current ones: fetched
   * rather than cached, in case they were edited on Forward Email's site.
   */
  async function update(a: ForwardEmailAlias, change: object): Promise<ForwardEmailAlias> {
    const { data: now } = await send(aliasPath(a));
    const { data } = await send(aliasPath(a), 'PUT', { description: now.description ?? '', labels: now.labels ?? [], ...change });
    return { ...data, domain: a.domain }; // the response only has the domain's id
  }

  return {
    async check() {
      await send('/v1/domains');
    },

    async domains(): Promise<AliasDomain[]> {
      return (await paidDomains()).map((d) => ({ value: d.id, suffix: `@${d.name}` }));
    },

    async list(onProgress?: (progress: string) => void): Promise<ForwardEmailAlias[]> {
      let count = 0;
      const perDomain = await Promise.all(
        (await paidDomains()).map(async (d) => {
          const aliases = await all<ForwardEmailAlias>(`/v1/domains/${d.id}/aliases`);
          count += aliases.length;
          onProgress?.(`Fetched ${count.toLocaleString()} aliases…`);
          return aliases;
        }),
      );
      // Catch-alls ("*") and regular expressions ("/^…/") are rules, not addresses to copy.
      return perDomain.flat().filter((a) => a.name !== '*' && !a.name.startsWith('/'));
    },

    // Without a prefix Forward Email picks two random words. Mail goes to the account's own address.
    async create({ description, forDomain, prefix, domain }: CreateAliasInput): Promise<ForwardEmailAlias> {
      const target = domain ?? (await paidDomains())[0]?.id;
      if (!target) throw new Error('Forward Email: no domain on a paid plan');
      const host = hostnameOf(forDomain);
      const { data } = await send(`/v1/domains/${target}/aliases`, 'POST', {
        name: prefix,
        description: description || (host ? `Used on ${host}`.slice(0, 150) : undefined), // 150 is their limit
      });
      // The response has the whole domain, members included; keep what the alias list has.
      return { ...data, domain: { id: data.domain.id, name: data.domain.name } };
    },

    setEnabled: (a: ForwardEmailAlias, enabled: boolean) => update(a, { is_enabled: enabled }),
    setDescription: (a: ForwardEmailAlias, description: string) => update(a, { description }),

    async delete(a: ForwardEmailAlias) {
      await send(aliasPath(a), 'DELETE');
    },

    // No per-alias link by name; search the domain's list for it.
    async webUrl(a: ForwardEmailAlias) {
      return `${WEB}/my-account/domains/${encodeURIComponent(a.domain.name)}/aliases?${new URLSearchParams({ q: a.name })}`;
    },
  };
}

import { hostnameOf } from '@/lib/prefix';
import type { Alias, AliasDomain, CreateAliasInput, Stat } from '@/lib/types';

// API docs: https://github.com/simple-login/app/blob/master/docs/api.md
export const SIMPLELOGIN_API = 'https://app.simplelogin.io';

/** Dropdown group for the domains SimpleLogin shares between all its users. */
export const SHARED_DOMAINS = 'SimpleLogin domains';

/** As SimpleLogin returns it; cached whole. Only the fields we read are typed. */
export type SimpleLoginAlias = {
  id: number;
  email: string;
  enabled: boolean;
  note: string | null;
  creation_timestamp: number; // seconds
  latest_activity?: { timestamp: number } | null; // seconds
  [field: string]: unknown;
};

export const toAlias = (a: SimpleLoginAlias): Alias => ({
  id: String(a.id),
  email: a.email,
  description: a.note ?? '',
  forDomain: '',
  enabled: a.enabled,
  createdAt: a.creation_timestamp * 1000,
  lastActivityAt: a.latest_activity ? a.latest_activity.timestamp * 1000 : undefined,
});

// For comparing with the cache: Chrome's storage hands objects back with their keys sorted.
const canonical = (value: unknown) =>
  JSON.stringify(value, (_, v) =>
    v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]])) : v,
  );

export function createSimpleLoginClient(token: string, onResponse?: (status: number) => void) {
  // Rate limits (per user): /api/v2/aliases is 50/minute, with a fixed page size of 20.
  async function request(
    path: string,
    init: RequestInit = {},
    onProgress?: (progress: string) => void,
    retries = 2,
  ): Promise<any> {
    const res = await fetch(`${SIMPLELOGIN_API}${path}`, {
      ...init,
      headers: { Authentication: token, 'Content-Type': 'application/json' },
    });
    onResponse?.(res.status);
    if (res.status === 429 && retries > 0) {
      // Chrome stops a service worker after ~30s without extension API calls, which would kill a
      // full refresh (1000+ aliases is 50+ pages, past the per-minute limit) mid-wait. Any API call
      // resets that timer, so ping one while waiting.
      const retryAfter = res.headers.get('Retry-After');
      const seconds = retryAfter === null ? 60 : Number(retryAfter);
      onProgress?.(`Rate limited by SimpleLogin, retrying in ${seconds}s`);
      const keepAlive = setInterval(() => browser.runtime.getPlatformInfo(), 20_000);
      try {
        await new Promise((r) => setTimeout(r, seconds * 1000));
      } finally {
        clearInterval(keepAlive);
      }
      return request(path, init, onProgress, retries - 1);
    }
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`SimpleLogin ${res.status}: ${body.error ?? res.statusText}`);
    return body;
  }

  return {
    async check() {
      await request('/api/user_info');
    },

    // Suffixes look like "@example.org" or ".uzfdv@example.com"; the random word is new on every
    // call, so the value is the signed suffix itself (SimpleLogin accepts it for 10 minutes).
    async domains(): Promise<AliasDomain[]> {
      const { suffixes } = await request('/api/v5/alias/options');
      return suffixes.map((s: { suffix: string; signed_suffix: string; is_custom: boolean }) => ({
        value: s.signed_suffix,
        suffix: s.suffix,
        group: s.is_custom ? 'Your domains' : SHARED_DOMAINS,
      }));
    },

    // Same numbers as the SimpleLogin dashboard; email logs are kept for 14 days.
    async stats(): Promise<Stat[]> {
      const s = await request('/api/stats');
      return [
        { label: 'Aliases', period: 'All time', value: s.nb_alias },
        { label: 'Forwarded', period: 'Last 14 days', value: s.nb_forward },
        { label: 'Replies/Sent', period: 'Last 14 days', value: s.nb_reply },
        { label: 'Blocked', period: 'Last 14 days', value: s.nb_block },
      ];
    },

    /**
     * The API can't filter by date, but its order is pinned first, then newest of (created, latest
     * email activity). So anything new or changed comes first: with `cached`, stop at the first
     * unpinned page identical to the cache and keep the cached rest. Deletions elsewhere and quiet
     * edits (e.g. toggled on SimpleLogin's site) need a full list without `cached`.
     */
    async list(onProgress?: (progress: string) => void, cached?: SimpleLoginAlias[]): Promise<SimpleLoginAlias[]> {
      const cachedJson = new Map(cached?.map((a) => [a.id, canonical(a)]));
      const fresh: SimpleLoginAlias[] = [];
      for (let page = 0; ; page++) {
        const { aliases }: { aliases: SimpleLoginAlias[] } = await request(`/api/v2/aliases?page_id=${page}`, {}, onProgress);
        fresh.push(...aliases);
        onProgress?.(`Fetched ${fresh.length.toLocaleString()} aliases…`);
        if (aliases.length < 20) return fresh;

        const unchanged = aliases.every((a) => !a.pinned && cachedJson.get(a.id) === canonical(a));
        if (cached && unchanged) {
          const seen = new Set(fresh.map((a) => a.id));
          return [...fresh, ...cached.filter((a) => !seen.has(a.id))];
        }
      }
    },

    // SimpleLogin only has a toggle; if the cache was stale and it already had that state, toggle back.
    async setEnabled(a: SimpleLoginAlias, want: boolean): Promise<SimpleLoginAlias> {
      let { enabled } = await request(`/api/aliases/${a.id}/toggle`, { method: 'POST' });
      if (enabled !== want) ({ enabled } = await request(`/api/aliases/${a.id}/toggle`, { method: 'POST' }));
      return { ...a, enabled };
    },

    async setDescription(a: SimpleLoginAlias, note: string): Promise<SimpleLoginAlias> {
      await request(`/api/aliases/${a.id}`, { method: 'PATCH', body: JSON.stringify({ note }) });
      return { ...a, note };
    },

    // The dashboard has no per-alias page; search it for the address.
    async webUrl(a: SimpleLoginAlias) {
      return `${SIMPLELOGIN_API}/dashboard/?${new URLSearchParams({ sort: '', filter: '', query: a.email })}`;
    },

    async delete(a: SimpleLoginAlias) {
      await request(`/api/aliases/${a.id}`, { method: 'DELETE' });
    },

    async create({ description, forDomain, prefix, domain }: CreateAliasInput): Promise<SimpleLoginAlias> {
      const query = `?${new URLSearchParams({ hostname: hostnameOf(forDomain) })}`;
      // Same note style as SimpleLogin's own extension when the user wrote none.
      const host = hostnameOf(forDomain);
      const note = description || (host ? `Used on ${host}` : undefined);
      if (!prefix) {
        return request(`/api/alias/random/new${query}`, { method: 'POST', body: JSON.stringify({ note }) });
      }

      // Custom prefix: needs a signed suffix (from domains(), or the first on offer) and the
      // mailbox(es) that receive the mail.
      const [signedSuffix, { mailboxes }] = await Promise.all([
        domain ?? request(`/api/v5/alias/options${query}`).then((o) => o.suffixes[0]?.signed_suffix),
        request('/api/v2/mailboxes'),
      ]);
      const mailbox = mailboxes.find((m: { default: boolean }) => m.default) ?? mailboxes[0];
      if (!signedSuffix) throw new Error('SimpleLogin: no domain available');
      if (!mailbox) throw new Error('SimpleLogin: no mailbox available');

      return request(`/api/v3/alias/custom/new${query}`, {
        method: 'POST',
        body: JSON.stringify({ alias_prefix: prefix, signed_suffix: signedSuffix, mailbox_ids: [mailbox.id], note }),
      });
    },
  };
}

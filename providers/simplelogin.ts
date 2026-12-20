import type { Alias, AliasDomain, CreateAliasInput, Stat } from '@/lib/types';

// API docs: https://github.com/simple-login/app/blob/master/docs/api.md
export const SIMPLELOGIN_API = 'https://app.simplelogin.io';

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

// SimpleLogin wants a bare hostname; the popup passes an origin.
const hostnameOf = (forDomain?: string) => {
  try {
    return forDomain ? new URL(forDomain).hostname : '';
  } catch {
    return forDomain ?? '';
  }
};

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

    // Suffixes look like "@isethi.com" (custom domain) or ".slofb@sl.isethi.com" (shared domain + word).
    async domains(): Promise<AliasDomain[]> {
      const { suffixes } = await request('/api/v5/alias/options');
      return suffixes.map(({ suffix }: { suffix: string }) => {
        const at = suffix.lastIndexOf('@');
        return { value: suffix, domain: suffix.slice(at + 1), hint: suffix.slice(0, at) || undefined };
      });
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
      const cachedJson = new Map(cached?.map((a) => [a.id, JSON.stringify(a)]));
      const fresh: SimpleLoginAlias[] = [];
      for (let page = 0; ; page++) {
        const { aliases }: { aliases: SimpleLoginAlias[] } = await request(`/api/v2/aliases?page_id=${page}`, {}, onProgress);
        fresh.push(...aliases);
        onProgress?.(`Fetched ${fresh.length.toLocaleString()} aliases…`);
        if (aliases.length < 20) return fresh;

        const unchanged = aliases.every((a) => !a.pinned && cachedJson.get(a.id) === JSON.stringify(a));
        if (cached && unchanged) {
          const seen = new Set(fresh.map((a) => a.id));
          return [...fresh, ...cached.filter((a) => !seen.has(a.id))];
        }
      }
    },

    // SimpleLogin only has a toggle; if the cache was stale and it was already off, toggle back.
    async disable(a: SimpleLoginAlias): Promise<SimpleLoginAlias> {
      let { enabled } = await request(`/api/aliases/${a.id}/toggle`, { method: 'POST' });
      if (enabled) ({ enabled } = await request(`/api/aliases/${a.id}/toggle`, { method: 'POST' }));
      return { ...a, enabled };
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

      // Custom prefix: needs a signed suffix and the mailbox(es) that receive the mail. Signed suffixes
      // expire, so fetch them now and match the chosen one by its plain suffix.
      const [options, { mailboxes }] = await Promise.all([
        request(`/api/v5/alias/options${query}`),
        request('/api/v2/mailboxes'),
      ]);
      if (!options.can_create) throw new Error('SimpleLogin: alias limit reached');
      const suffix = domain
        ? options.suffixes.find((s: { suffix: string }) => s.suffix === domain)
        : options.suffixes[0];
      const mailbox = mailboxes.find((m: { default: boolean }) => m.default) ?? mailboxes[0];
      if (!suffix) throw new Error(`SimpleLogin: ${domain ?? 'no domain'} is not available`);
      if (!mailbox) throw new Error('SimpleLogin: no mailbox available');

      return request(`/api/v3/alias/custom/new${query}`, {
        method: 'POST',
        body: JSON.stringify({ alias_prefix: prefix, signed_suffix: suffix.signed_suffix, mailbox_ids: [mailbox.id], note }),
      });
    },
  };
}

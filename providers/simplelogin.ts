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
  [field: string]: unknown;
};

export const toAlias = (a: SimpleLoginAlias): Alias => ({
  id: String(a.id),
  email: a.email,
  description: a.note ?? '',
  forDomain: '',
  enabled: a.enabled,
  createdAt: a.creation_timestamp * 1000,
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

    async list(onProgress?: (progress: string) => void): Promise<SimpleLoginAlias[]> {
      const all: SimpleLoginAlias[] = [];
      // ponytail: sequential 20-per-page fetch; the popup cache hides the latency.
      for (let page = 0; ; page++) {
        const { aliases } = await request(`/api/v2/aliases?page_id=${page}`, {}, onProgress);
        all.push(...aliases);
        onProgress?.(`Fetched ${all.length.toLocaleString()} aliases…`);
        if (aliases.length < 20) return all;
      }
    },

    async create({ description, forDomain, prefix, domain }: CreateAliasInput): Promise<SimpleLoginAlias> {
      const query = `?${new URLSearchParams({ hostname: hostnameOf(forDomain) })}`;
      const note = description || undefined;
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

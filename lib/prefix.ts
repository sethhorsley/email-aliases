// ponytail: a short list of common second-level registries, not the full Public Suffix List.
// Pull in `tldts` if sites like foo.blogspot.com or city.state.us need to come out right.
const SECOND_LEVEL = new Set(['co', 'com', 'org', 'net', 'gov', 'edu', 'ac', 'ne', 'or', 'go']);

/** The site's own name, without subdomains or TLD: checkout.stripe.com → stripe, www.bbc.co.uk → bbc. */
export function siteName(hostname: string): string {
  if (/^[\d.]+$/.test(hostname) || hostname.includes(':')) return ''; // IP address
  const labels = hostname.toLowerCase().split('.').filter(Boolean);
  if (labels.length < 2) return labels[0] ?? ''; // localhost
  const [second, tld] = labels.slice(-2) as [string, string];
  if (labels.length >= 3 && tld.length === 2 && SECOND_LEVEL.has(second)) return labels.at(-3)!;
  return second;
}

// RFC 5321: the part before @ is at most 64 characters, the whole address at most 254.
/** Longest prefix that keeps prefix + suffix (e.g. ".uzfdv@seth4242.com") a valid address. */
export function maxPrefixLength(suffix: string): number {
  const at = suffix.lastIndexOf('@');
  const localTail = at === -1 ? 0 : at; // characters the provider adds before the @
  return Math.max(0, Math.min(64 - localTail, 254 - suffix.length));
}

/** Random lowercase letters and digits, valid as a prefix for every provider. */
export function randomPrefix(length = 8): string {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  return Array.from(crypto.getRandomValues(new Uint8Array(length)), (n) => chars[n % chars.length]).join('');
}

/** The popup passes an origin; provider notes and queries want a bare hostname. */
export const hostnameOf = (forDomain?: string) => {
  try {
    return forDomain ? new URL(forDomain).hostname : '';
  } catch {
    return forDomain ?? '';
  }
};

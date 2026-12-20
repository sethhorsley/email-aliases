import type { Alias } from './types';

const byText = (pick: (a: Alias) => string) => (a: Alias, b: Alias) => {
  const [x, y] = [pick(a), pick(b)];
  // Empty values last, so "by description" starts with described aliases.
  return !x !== !y ? (x ? -1 : 1) : x.localeCompare(y);
};

/**
 * Sorts for the merged list. A provider without a sort's field (e.g. no activity data) falls back
 * to creation date, so its aliases interleave by when they were created.
 */
export const SORTS = {
  activity: {
    label: 'Most recent activity',
    compare: (a: Alias, b: Alias) => (b.lastActivityAt ?? b.createdAt) - (a.lastActivityAt ?? a.createdAt),
  },
  newest: { label: 'Created: newest first', compare: (a: Alias, b: Alias) => b.createdAt - a.createdAt },
  oldest: { label: 'Created: oldest first', compare: (a: Alias, b: Alias) => a.createdAt - b.createdAt },
  emailAsc: { label: 'Email A–Z', compare: byText((a) => a.email) },
  emailDesc: { label: 'Email Z–A', compare: (a: Alias, b: Alias) => byText((x) => x.email)(b, a) },
  description: { label: 'Description A–Z', compare: byText((a) => a.description) },
} satisfies Record<string, { label: string; compare: (a: Alias, b: Alias) => number }>;

export type SortKey = keyof typeof SORTS;

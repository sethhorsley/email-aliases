import { expect, test } from 'vitest';
import { summarizeRequests } from './providers';

test('summarizeRequests buckets by age and counts rate limits', () => {
  const now = 10 * 86_400_000;
  const log = [
    { at: now - 10_000, status: 200 },
    { at: now - 30 * 60_000, status: 429 },
    { at: now - 5 * 3_600_000, status: 200 },
    { at: now - 2 * 86_400_000, status: 429 },
  ];
  expect(summarizeRequests(log, now)).toEqual({ lastMinute: 1, lastHour: 2, lastDay: 3, rateLimitedLastDay: 1 });
});

import { expect, test } from 'vitest';
import { SORTS } from './sort';
import type { Alias } from './types';

const alias = (email: string, createdAt: number, extra: Partial<Alias> = {}): Alias => ({
  id: email,
  email,
  description: '',
  forDomain: '',
  enabled: true,
  createdAt,
  ...extra,
});

test('activity sort falls back to creation date when there is no activity', () => {
  const list = [
    alias('old-but-active@x', 1, { lastActivityAt: 50 }),
    alias('new-no-activity@x', 40),
    alias('mid@x', 30, { lastActivityAt: 30 }),
  ];
  expect(list.sort(SORTS.activity.compare).map((a) => a.email)).toEqual(['old-but-active@x', 'new-no-activity@x', 'mid@x']);
});

test('description sort puts empty descriptions last', () => {
  const list = [alias('a@x', 1), alias('b@x', 2, { description: 'zoo' }), alias('c@x', 3, { description: 'apple' })];
  expect(list.sort(SORTS.description.compare).map((a) => a.email)).toEqual(['c@x', 'b@x', 'a@x']);
});

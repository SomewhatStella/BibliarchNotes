import {expect, it} from 'vitest';
import {addDays, welcomeReason, type Streak} from '../src/retention';

const today = '2026-11-28';
const s = (o: Partial<Streak>): Streak => ({current: 1, best: 1, today: true, total_days: 1, recent: [today], ...o});
const at = (day: string) => day + 'T18:00:00Z';

it('shows the tour once to a new account', () => {
  expect(welcomeReason({createdAt: at(today), streak: s({}), today})).toBe('new');
  expect(welcomeReason({createdAt: at(addDays(today, -3)), streak: s({recent: [addDays(today, -1), today], total_days: 2}), today})).toBe('new');
  expect(welcomeReason({createdAt: at(today), streak: s({}), today, seenDay: today})).toBeNull();
  expect(welcomeReason({createdAt: at(addDays(today, -5)), streak: s({}), today, seenDay: addDays(today, -5)})).toBeNull();
});

it('leaves regular writers alone', () => {
  expect(welcomeReason({createdAt: at('2026-01-02'), streak: s({recent: [addDays(today, -2), today], total_days: 40}), today})).toBeNull();
  expect(welcomeReason({createdAt: at('2026-01-02'), streak: s({recent: [addDays(today, -20), today], total_days: 40}), today})).toBeNull();
});

it('shows it again after three weeks away, once per absence', () => {
  const away = s({recent: [addDays(today, -21), today], total_days: 9});
  expect(welcomeReason({createdAt: at('2026-01-02'), streak: away, today})).toBe('returning');
  expect(welcomeReason({createdAt: at('2026-01-02'), streak: away, today, seenDay: today})).toBeNull();
  expect(welcomeReason({createdAt: at('2026-01-02'), streak: away, today, seenDay: addDays(today, -60)})).toBe('returning');
  // Last visit older than the 28 days `recent` covers.
  expect(welcomeReason({createdAt: at('2026-01-02'), streak: s({total_days: 6}), today})).toBe('returning');
  // An old account with no recorded visits (visits were only recorded from Nov 13).
  expect(welcomeReason({createdAt: at('2026-03-02'), streak: s({}), today})).toBe('returning');
});

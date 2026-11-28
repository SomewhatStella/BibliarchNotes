import {describe, it, expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {
  addDays, badges, calendarDays, chicagoDay, finishedChapters, isIOS, mergeProgress, MILESTONES, nextMilestone, normalizeStreak,
  parseLastUsed, promptForDay, PROMPTS, shouldShowInstallTip, streakCopy, type Streak,
} from '../src/retention';

const s = (o: Partial<Streak>): Streak => ({current: 0, best: 0, today: true, total_days: 0, recent: [], ...o});

describe('streak display', () => {
  it('checks the my_streak() answer and never trusts junk', () => {
    expect(normalizeStreak(null)).toBeNull();
    expect(normalizeStreak('x')).toBeNull();
    expect(normalizeStreak({current: 3, best: 2, today: true, total_days: 9, recent: ['2026-11-25', 'bad', 4, '2026-11-26']}))
      .toEqual({current: 3, best: 3, today: true, total_days: 9, recent: ['2026-11-25', '2026-11-26']});
    expect(normalizeStreak({current: -2, best: 'x'})).toEqual({current: 0, best: 0, today: false, total_days: 0, recent: []});
  });
  it('asks to come back tomorrow for one more day', () => {
    expect(streakCopy(s({current: 3, best: 3, total_days: 3})).next).toBe('Come back tomorrow to make it 4 days.');
    expect(streakCopy(s({current: 3, best: 3, total_days: 3})).headline).toBe('3 days in a row');
    expect(streakCopy(s({current: 1, best: 1, total_days: 1})).headline).toBe('Day one of your streak');
    expect(streakCopy(s({current: 1, best: 1, total_days: 1})).chip).toBe('1 day');
  });
  it('is kind when a streak broke', () => {
    const c = streakCopy(s({current: 1, best: 12, total_days: 30}));
    expect(c.headline).toBe('New streak starts today');
    expect(c.next).toContain('best so far is 12 days');
    expect(`${c.headline} ${c.next}`).not.toMatch(/lost|broke|missed|failed/i);
    expect(streakCopy(s({current: 0, best: 5, today: false})).headline).toBe('New streak starts today');
  });
  it('builds a four-week calendar ending today', () => {
    const cal = calendarDays('2026-11-27', ['2026-11-27', '2026-11-25', '2026-10-30', '2026-10-29']);
    expect(cal).toHaveLength(28);
    expect(cal[0].day).toBe('2026-10-31');
    expect(cal[27]).toEqual({day: '2026-11-27', active: true, today: true});
    expect(cal.filter(d => d.active).map(d => d.day)).toEqual(['2026-11-25', '2026-11-27']);
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });
  it('uses Central time like the database', () => {
    // 03:00 UTC on the 28th is still the 27th in Chicago.
    expect(chicagoDay(new Date('2026-11-28T03:00:00Z'))).toBe('2026-11-27');
  });
  it('celebrates each milestone once, and only the highest one reached', () => {
    expect(nextMilestone(2, [])).toEqual({show: null, seen: []});
    expect(nextMilestone(3, [])).toEqual({show: 3, seen: [3]});
    expect(nextMilestone(4, [3]).show).toBeNull();
    expect(nextMilestone(8, [])).toEqual({show: 7, seen: [3, 7]});
    expect(nextMilestone(1, [3, 7]).seen).toEqual([3, 7]);
    expect(nextMilestone(150, []).seen).toEqual([...MILESTONES]);
  });
});

describe('prompt of the day', () => {
  it('has at least 60 distinct prompts of every kind', () => {
    expect(PROMPTS.length).toBeGreaterThanOrEqual(60);
    expect(new Set(PROMPTS.map(p => p.text)).size).toBe(PROMPTS.length);
    for (const kind of ['Writing', 'Character', 'World']) expect(PROMPTS.filter(p => p.kind === kind).length).toBeGreaterThanOrEqual(15);
  });
  it('is the same for everyone on a day and changes the next day', () => {
    expect(promptForDay('2026-11-27')).toEqual(promptForDay('2026-11-27'));
    expect(promptForDay('2026-11-27')).not.toEqual(promptForDay('2026-11-28'));
  });
  it('shows every prompt once before any repeats', () => {
    const seen = new Set<string>();
    let day = '2026-01-01';
    for (let i = 0; i < PROMPTS.length; i++) { seen.add(promptForDay(day).text); day = addDays(day, 1); }
    expect(seen.size).toBe(PROMPTS.length);
  });
});

describe('badges', () => {
  const earned = (...a: Parameters<typeof badges>) => badges(...a).filter(b => b.earned).map(b => b.id);
  it('starts with none', () => expect(earned(null, {})).toEqual([]));
  it('follows the rules', () => {
    expect(earned({best: 7, total_days: 29}, {stories: 1})).toEqual(['first-story', 'streak-7']);
    expect(earned({best: 6, total_days: 30}, {books: 2, words: 10_000, chaptersFinished: 1}))
      .toEqual(['first-book', 'first-chapter', 'words-1k', 'words-10k', 'days-30']);
    expect(earned(null, {words: 50_000})).toContain('words-50k');
  });
  it('keeps earned progress when numbers drop', () => {
    expect(mergeProgress({stories: 2, words: 900}, {stories: 0, words: 1200, books: 1})).toEqual({stories: 2, words: 1200, books: 1});
  });
  it('counts a chapter as finished once the writer has moved on', () => {
    expect(finishedChapters([1200])).toBe(0);
    expect(finishedChapters([1200, 0])).toBe(0);
    expect(finishedChapters([1200, 40])).toBe(1);
    expect(finishedChapters([300, 900, 10])).toBe(1);
  });
});

describe('continue and the home-screen tip', () => {
  it('only accepts same-site paths into Books or Notes', () => {
    expect(parseLastUsed(JSON.stringify({app: 'notes', path: '/notes/story/abc', title: 'Moon', at: 1}))).toEqual({app: 'notes', path: '/notes/story/abc', title: 'Moon', at: 1});
    expect(parseLastUsed(JSON.stringify({app: 'books', path: '/books?book=1', title: 'B', at: 1}))?.path).toBe('/books?book=1');
    for (const path of ['https://evil.example', '//evil.example', '/notes/../x y', '/admin', 'javascript:alert(1)']) expect(parseLastUsed(JSON.stringify({app: 'notes', path}))).toBeNull();
    expect(parseLastUsed(JSON.stringify({app: 'books', path: '/notes/story/1'}))).toBeNull();
    expect(parseLastUsed('{nope')).toBeNull();
  });
  it('shows the tip on phones from the second day, once', () => {
    const base = {phone: true, standalone: false, totalDays: 2, dismissed: false};
    expect(shouldShowInstallTip(base)).toBe(true);
    expect(shouldShowInstallTip({...base, totalDays: 1})).toBe(false);
    expect(shouldShowInstallTip({...base, phone: false})).toBe(false);
    expect(shouldShowInstallTip({...base, standalone: true})).toBe(false);
    expect(shouldShowInstallTip({...base, dismissed: true})).toBe(false);
    expect(isIOS('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)')).toBe(true);
    expect(isIOS('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5)).toBe(true);
    expect(isIOS('Mozilla/5.0 (Linux; Android 15; Pixel 9)')).toBe(false);
  });
});

it('Books and Notes share the same streak code and styles', () => {
  const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
  expect(read('../../notes/src/lib/retention.ts')).toBe(read('../src/retention.ts'));
  expect(read('../../notes/src/components/Streak.tsx').replace('"../lib/retention"', '"./retention"')).toBe(read('../src/Streak.tsx'));
  expect(read('../../notes/src/app/retention.css')).toBe(read('../app/retention.css'));
  expect(read('../../notes/src/components/WelcomeTour.tsx').replace('"../lib/retention"', '"./retention"')).toBe(read('../src/WelcomeTour.tsx'));
});

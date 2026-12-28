import assert from 'node:assert/strict';
import { test } from 'node:test';

import { fetchWithTimeout, timeoutFor, REQUEST_TIMEOUT_MS, UPLOAD_TIMEOUT_MS } from './fetch-timeout.ts';
import { clamp, maxShift, shiftAround } from './zoom.ts';
import { BASE_TONE, COUPLE_COLORS, QUIZ, contrast, isCoupleColor, mix, palette, quizResult } from './palette.ts';
import { ANIMALS, MOODS, animalEmoji, freshMood, moodEmoji, withAnimal } from './personal.ts';
import { countByDay, dayKey, dayRange, memoryDays, monthGrid, monthRange } from './memories.ts';
import { QUESTIONS, QUESTION_COUNT } from '../i18n/questions.ts';
import { questionFor } from './question.ts';
import { daysTogether, fromCalendarDate, toCalendarDate } from './days-together.ts';
import { widgetContent } from './widget-content.ts';
import { formatInviteCode, isCompleteInviteCode, normalizeInviteCode } from './invite-code.ts';

test('normalizeInviteCode cleans typed and pasted input', () => {
  assert.equal(normalizeInviteCode('abcd-efgh'), 'ABCDEFGH');
  assert.equal(normalizeInviteCode('  k7m2 xq9p  '), 'K7M2XQ9P');
  assert.equal(normalizeInviteCode('O0I1ab'), 'AB', 'look-alike characters are never part of a code');
  assert.equal(normalizeInviteCode('ABCDEFGHJK'), 'ABCDEFGH', 'extra characters are cut');
  assert.equal(normalizeInviteCode('код: K7M2XQ9P'), 'K7M2XQ9P');
});

test('isCompleteInviteCode and formatInviteCode', () => {
  assert.equal(isCompleteInviteCode('K7M2XQ9P'), true);
  assert.equal(isCompleteInviteCode('K7M2XQ9'), false);
  assert.equal(isCompleteInviteCode('K7M2XQ90'), false);
  assert.equal(formatInviteCode('K7M2XQ9P'), 'K7M2-XQ9P');
  assert.equal(formatInviteCode('k7'), 'K7');
});

test('daysTogether counts the first day as day 1', () => {
  const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h);
  assert.equal(daysTogether('2026-12-24', at(2026, 12, 24)), 1);
  assert.equal(daysTogether('2026-12-24', at(2026, 12, 25, 0)), 2);
  assert.equal(daysTogether('2026-12-24', at(2026, 12, 24, 23)), 1, 'time of day does not matter');
  assert.equal(daysTogether('2024-02-14', at(2025, 2, 14)), 367, '2024 is a leap year');
  assert.equal(daysTogether('2026-03-28', at(2026, 3, 30)), 3, 'across a daylight-saving change');
});

test('daysTogether rejects future and invalid dates', () => {
  const now = new Date(2026, 11, 24);
  assert.equal(daysTogether('2026-12-25', now), null);
  assert.equal(daysTogether('2024-02-31', now), null);
  assert.equal(daysTogether('14.02.2024', now), null);
  assert.equal(daysTogether('', now), null);
});

const texts = { hug: 'Обнимашки 🤗', kiss: 'Поцелуй 😘', photo: 'Фото 📷', drawing: 'Рисунок ✏️', voice: 'Голосовая записка 🎤', waiting: 'Пока ничего нет' };

test('the widget shows the newest thing the partner sent, never my own posts', () => {
  const content = widgetContent({
    myId: 'me',
    partnerName: 'Саша',
    daysLabel: '100 дней вместе',
    texts,
    posts: [
      { id: '3', authorId: 'me', kind: 'note', body: 'моё, новее' },
      { id: '2', authorId: 'partner', kind: 'note', body: '  Скучаю  ' },
      { id: '1', authorId: 'partner', kind: 'note', body: 'старое' },
    ],
  });
  assert.deepEqual(content, { title: 'Саша', body: 'Скучаю', footer: '100 дней вместе', image: null, postId: '2' });
});

test('hugs and kisses get their own text; an empty feed shows a waiting line', () => {
  const base = { myId: 'me', partnerName: 'Саша', daysLabel: null, texts };
  const one = (kind: string) => widgetContent({ ...base, posts: [{ id: '1', authorId: 'partner', kind, body: null }] });
  assert.equal(one('hug')?.body, 'Обнимашки 🤗');
  assert.equal(one('kiss')?.body, 'Поцелуй 😘');
  assert.deepEqual(widgetContent({ ...base, posts: [{ id: '1', authorId: 'me', kind: 'note', body: 'x' }] }), {
    title: 'Саша',
    body: 'Пока ничего нет',
    footer: '',
    image: null,
    postId: null,
  });
});

test('a photo or drawing from the partner goes on the widget as an image, with a text to fall back on', () => {
  const base = { myId: 'me', partnerName: 'Саша', daysLabel: null, texts };
  const photo = widgetContent({
    ...base,
    posts: [
      { id: 'p2', authorId: 'partner', kind: 'photo', body: null },
      { id: 'p1', authorId: 'partner', kind: 'note', body: 'текст' },
    ],
  });
  assert.deepEqual(photo?.image, { postId: 'p2', kind: 'photo' });
  assert.equal(photo?.body, 'Фото 📷');

  const drawing = widgetContent({ ...base, posts: [{ id: 'd1', authorId: 'partner', kind: 'drawing', body: null }] });
  assert.deepEqual(drawing?.image, { postId: 'd1', kind: 'drawing' });
  assert.equal(drawing?.body, 'Рисунок ✏️');

  // A newer note replaces the image; my own photo never shows on my widget.
  const after = widgetContent({
    ...base,
    posts: [
      { id: 'm1', authorId: 'me', kind: 'photo', body: null },
      { id: 'n2', authorId: 'partner', kind: 'note', body: 'новее' },
      { id: 'p2', authorId: 'partner', kind: 'photo', body: null },
    ],
  });
  assert.equal(after?.image, null);
  assert.equal(after?.body, 'новее');
});

test('outside a couple the widget is neutral', () => {
  assert.equal(widgetContent(null), null);
});

test('a stroke becomes a smooth path; a tap becomes a dot', async () => {
  const { strokePath, addPoint } = await import('./stroke-path.ts');
  assert.equal(strokePath([]), '');
  assert.equal(strokePath([{ x: 5, y: 7.26 }]), 'M5 7.3l0.1 0');
  assert.equal(strokePath([{ x: 0, y: 0 }, { x: 10, y: 0 }]), 'M0 0L10 0');
  assert.equal(
    strokePath([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }]),
    'M0 0Q10 0 10 5L10 10',
    'the corner point steers the curve, the curve passes the midpoint',
  );

  const start = [{ x: 0, y: 0 }];
  assert.equal(addPoint(start, { x: 1, y: 1 }), start, 'a tiny move adds nothing');
  assert.deepEqual(addPoint(start, { x: 3, y: 0 }), [{ x: 0, y: 0 }, { x: 3, y: 0 }]);
});

/** A server that never answers: the request ends only when it is cancelled. */
const silent: typeof fetch = (_input, init) =>
  new Promise((_resolve, reject) => {
    init?.signal?.addEventListener('abort', () => reject(new Error('Aborted')));
  });

test('fetchWithTimeout gives up on a request that gets no answer', async () => {
  const started = Date.now();
  await assert.rejects(fetchWithTimeout(silent, () => 30)('https://x.test/rest/v1/posts'), /network timeout/);
  assert.ok(Date.now() - started < 2000);
});

test('fetchWithTimeout passes answers and other failures through', async () => {
  const ok: typeof fetch = async () => new Response('fine');
  assert.equal(await (await fetchWithTimeout(ok, () => 30)('https://x.test/')).text(), 'fine');

  const broken: typeof fetch = async () => {
    throw new TypeError('Network request failed');
  };
  await assert.rejects(fetchWithTimeout(broken, () => 30)('https://x.test/'), /Network request failed/);

  // The caller cancelling is not reported as a timeout.
  const caller = new AbortController();
  const pending = fetchWithTimeout(silent, () => 5000)('https://x.test/', { signal: caller.signal });
  caller.abort();
  await assert.rejects(pending, /Aborted/);
});

test('timeoutFor gives only image uploads the long limit', () => {
  const base = 'https://x.supabase.co';
  assert.equal(timeoutFor(`${base}/storage/v1/object/media/c/a.jpg`, 'POST'), UPLOAD_TIMEOUT_MS);
  assert.equal(timeoutFor(`${base}/storage/v1/object/sign/media`, 'POST'), REQUEST_TIMEOUT_MS);
  assert.equal(timeoutFor(`${base}/storage/v1/object/media`, 'DELETE'), REQUEST_TIMEOUT_MS);
  assert.equal(timeoutFor(`${base}/rest/v1/posts`, 'POST'), REQUEST_TIMEOUT_MS);
  assert.equal(timeoutFor(`${base}/rest/v1/posts`, undefined), REQUEST_TIMEOUT_MS);
});

test('zoom maths', () => {
  assert.equal(clamp(5, 1, 4), 4);
  assert.equal(clamp(0.5, 1, 4), 1);
  assert.equal(maxShift(400, 1), 0, 'an unzoomed picture does not move');
  assert.equal(maxShift(400, 2), 200);
  // Zooming on the middle of the screen moves nothing.
  assert.equal(shiftAround(0, 0, 1, 3), 0);
  // The point under the fingers stays put: screen = shift + zoom * point.
  const focal = 120;
  const point = (focal - 30) / 1.5;
  const shift = shiftAround(focal, 30, 1.5, 3);
  assert.equal(shift + 3 * point, focal);
});

test('calendar dates go to a picker and back without shifting a day', () => {
  // Local time on purpose: the picker hands back a moment of the chosen local day.
  assert.equal(toCalendarDate(new Date(2024, 0, 5, 0, 0, 1)), '2024-01-05');
  assert.equal(toCalendarDate(new Date(2024, 11, 31, 23, 59, 59)), '2024-12-31');
  assert.equal(toCalendarDate(new Date(987, 2, 9, 12)), '0987-03-09');
  for (const value of ['2020-02-29', '2024-03-31', '2024-10-27', '1999-12-31']) {
    assert.equal(toCalendarDate(fromCalendarDate(value)!), value);
  }
  assert.equal(fromCalendarDate('2024-02-31'), null);
  assert.equal(fromCalendarDate('31.12.2024'), null);
  // What the app does with a picked day: it counts from that day.
  assert.equal(daysTogether(toCalendarDate(new Date(2024, 0, 1, 12)), new Date(2024, 0, 10, 9)), 10);
});

test('every couple colour gives readable text in both schemes', () => {
  for (const color of COUPLE_COLORS) {
    for (const scheme of ['light', 'dark'] as const) {
      const p = palette(color, scheme);
      const label = `${color}/${scheme}`;
      assert.ok(contrast(p.text, p.background) >= 12, `${label} text`);
      assert.ok(contrast(p.textSecondary, p.background) >= 4.5, `${label} secondary`);
      assert.ok(contrast(p.accentText, p.accent) >= 3.5, `${label} button label ${contrast(p.accentText, p.accent)}`);
      assert.ok(contrast(p.accent, p.background) >= 3, `${label} accent on page ${contrast(p.accent, p.background)}`);
      assert.ok(contrast(p.bubbleMineText, p.bubbleMine) >= 3.5, `${label} bubble`);
      for (const value of Object.values(p)) assert.match(value, /^#[0-9A-F]{6}$/);
    }
  }
  assert.equal(palette('rose', 'light').accent, '#E8456B');
  assert.equal(mix('#000000', '#FFFFFF', 0.5), '#808080');
});

test('the colour test reaches every colour and always answers', () => {
  const reached = new Set<string>();
  const options = [0, 1, 2, 3];
  for (const a of options) for (const b of options) for (const c of options) for (const d of options) {
    reached.add(quizResult([a, b, c, d]));
  }
  assert.deepEqual([...reached].sort(), [...COUPLE_COLORS].sort());
  // Each question offers every colour exactly once.
  for (const question of QUIZ) assert.deepEqual(question.flat().sort(), [...COUPLE_COLORS].sort());
  assert.equal(quizResult([2, 2, 3, 0]), 'rose');
  assert.equal(quizResult([]), 'rose');
  assert.equal(quizResult([9, 9]), 'rose');
  assert.equal(isCoupleColor('teal'), true);
  assert.equal(isCoupleColor('#fff'), false);
});

test('a mood fades after a day; unknown keys draw nothing', () => {
  const now = new Date('2026-12-28T12:00:00Z');
  const at = (hoursAgo: number) => new Date(now.getTime() - hoursAgo * 3_600_000).toISOString();
  assert.deepEqual(freshMood({ mood: 'miss', status: null, at: at(23) }, now)?.mood, 'miss');
  assert.equal(freshMood({ mood: 'miss', status: null, at: at(24) }, now), null);
  assert.equal(freshMood({ mood: null, status: null, at: at(1) }, now), null);
  assert.equal(freshMood({ mood: null, status: 'в дороге', at: at(1) }, now)?.status, 'в дороге');
  assert.equal(freshMood({ mood: 'miss', status: null, at: 'not a date' }, now), null);
  assert.equal(freshMood(null, now), null);
  assert.equal(animalEmoji('fox'), '🦊');
  assert.equal(animalEmoji('griffin'), '');
  assert.equal(moodEmoji(null), '');
  assert.equal(withAnimal('Аня', 'fox'), '🦊 Аня');
  assert.equal(withAnimal('Аня', null), 'Аня');
  // The server accepts keys of 2 to 12 small latin letters.
  for (const key of [...Object.keys(ANIMALS), ...Object.keys(MOODS)]) assert.match(key, /^[a-z]{2,12}$/);
});

test('memory days look back a year first, then closer; impossible days are skipped', () => {
  const days = memoryDays(new Date(2026, 11, 28, 15), 2);
  assert.deepEqual(days, [
    { kind: 'years', count: 1, day: '2025-12-28' },
    { kind: 'years', count: 2, day: '2024-12-28' },
    { kind: 'halfYear', count: 1, day: '2026-06-28' },
    { kind: 'month', count: 1, day: '2026-11-28' },
    { kind: 'week', count: 1, day: '2026-12-21' },
  ]);
  // 31 March: no 31 September half a year back and no 31 February a month back.
  assert.deepEqual(memoryDays(new Date(2026, 2, 31), 1).map((d) => d.kind), ['years', 'week']);
  // 29 February has a year-ago day only four years back.
  assert.deepEqual(memoryDays(new Date(2028, 1, 29), 4).filter((d) => d.kind === 'years').map((d) => d.count), [4]);
  assert.equal(memoryDays(new Date(2026, 0, 3))[memoryDays(new Date(2026, 0, 3)).length - 1].day, '2025-12-27');
});

test('a month is a Monday-first grid; posts are counted by local day', () => {
  // December 2026 starts on a Tuesday and has 31 days.
  const grid = monthGrid(2026, 11);
  assert.deepEqual(grid[0], [null, 1, 2, 3, 4, 5, 6]);
  assert.deepEqual(grid[grid.length - 1], [28, 29, 30, 31, null, null, null]);
  assert.equal(grid.flat().filter(Boolean).length, 31);
  // February 2027 starts on a Monday: exactly four rows.
  assert.equal(monthGrid(2027, 1).length, 4);
  assert.deepEqual(monthGrid(2027, 1)[0], [1, 2, 3, 4, 5, 6, 7]);

  const range = dayRange('2026-12-28')!;
  assert.equal(new Date(range.to).getTime() - new Date(range.from).getTime(), 86_400_000);
  assert.equal(dayKey(new Date(range.from)), '2026-12-28');
  assert.equal(dayRange('2026-02-30'), null);
  assert.equal(dayRange('yesterday'), null);
  assert.equal(monthRange(2026, 11).to, new Date(2027, 0, 1).toISOString());

  const counts = countByDay([new Date(2026, 11, 28, 0, 5).toISOString(), new Date(2026, 11, 28, 23, 55).toISOString(), new Date(2026, 11, 1, 12).toISOString(), 'junk']);
  assert.deepEqual([...counts].sort(), [['2026-12-01', 1], ['2026-12-28', 2]]);
});

test('each day has one question, the next day the next one, round and round', () => {
  assert.equal(questionFor('2026-12-28', 30), (questionFor('2026-12-27', 30) + 1) % 30);
  assert.equal(questionFor('2026-12-28', 30), questionFor('2027-01-27', 30));
  const seen = new Set(Array.from({ length: 30 }, (_, i) => questionFor(`2027-01-${String(i + 1).padStart(2, '0')}`, 30)));
  assert.equal(seen.size, 30);
  assert.equal(questionFor('1969-12-31', 30), 29);
  assert.equal(questionFor('soon', 30), 0);
  assert.equal(questionFor('2026-12-28', 0), 0);
  // The lists must stay in step: the number of a question means the same in every language.
  assert.equal(QUESTIONS.be.length, QUESTION_COUNT);
  assert.equal(QUESTIONS.en.length, QUESTION_COUNT);
});

test('the app and the server share one recovery-code module, byte for byte', async () => {
  // The app's bundler cannot reach into the server's folder and the server
  // cannot reach out of it, so the file exists twice. They must never drift:
  // a code made by one has to be read by the other.
  const { readFileSync } = await import('node:fs');
  const here = readFileSync(new URL('./recovery-code.ts', import.meta.url), 'utf8');
  const there = readFileSync(new URL('../../supabase/functions/_shared/recovery-code.ts', import.meta.url), 'utf8');
  assert.equal(here, there);
});

test('a voice note from the partner goes on the widget as a line of text', () => {
  const content = widgetContent({
    myId: 'me',
    partnerName: 'Саша',
    posts: [{ id: 'v1', authorId: 'partner', kind: 'voice', body: null }],
    daysLabel: null,
    texts: { hug: 'h', kiss: 'k', photo: 'p', drawing: 'd', voice: 'Голосовая записка 🎤', waiting: 'w' },
  });
  assert.equal(content?.body, 'Голосовая записка 🎤');
  assert.equal(content?.image, null);
});

test('the widgets know the same couple colours as the app', async () => {
  // The tones are written twice (TypeScript for the app, Kotlin for the widgets); they must not drift.
  const { readFileSync } = await import('node:fs');
  const kotlin = readFileSync(
    new URL('../../modules/widget/android/src/main/java/app/ryadom/widget/WidgetColors.kt', import.meta.url),
    'utf8',
  );
  const inKotlin = Object.fromEntries([...kotlin.matchAll(/"([a-z]+)" to "(#[0-9A-F]{6})"/g)].map((m) => [m[1], m[2]]));
  assert.deepEqual(inKotlin, BASE_TONE);
});

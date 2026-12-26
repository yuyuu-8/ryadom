import assert from 'node:assert/strict';
import { test } from 'node:test';

import { daysTogether } from './days-together.ts';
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

const texts = { hug: 'Обнимашки 🤗', kiss: 'Поцелуй 😘', photo: 'Фото 📷', drawing: 'Рисунок ✏️', waiting: 'Пока ничего нет' };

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

import './style.css';

import { BACKGROUND, Drawing, render, renderStrokes } from './drawing.ts';
import { errorKey, messagesFor } from './i18n.ts';

// --- Telegram bridge ---------------------------------------------------------

type TelegramWebApp = {
  initData: string;
  initDataUnsafe: { user?: { language_code?: string } };
  ready(): void;
  expand(): void;
  close(): void;
  disableVerticalSwipes?: () => void;
  switchInlineQuery(query: string, chooseChatTypes?: string[]): void;
  /** Bot API 8.0+. */
  shareMessage?: (messageId: string, callback?: (sent: boolean) => void) => void;
  isVersionAtLeast?: (version: string) => boolean;
  HapticFeedback?: { notificationOccurred(type: 'success' | 'error'): void };
};

const telegram = (window as { Telegram?: { WebApp?: TelegramWebApp } }).Telegram?.WebApp;
// The script also loads in a normal browser, but then initData is empty.
const insideTelegram = Boolean(telegram?.initData);
const openedFromInlineMode = new URLSearchParams(location.search).get('from') === 'inline';
const apiUrl = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');

const t = messagesFor(
  telegram?.initDataUnsafe.user?.language_code ?? (insideTelegram ? undefined : navigator.language),
);

// --- Elements ----------------------------------------------------------------

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const canvas = $<HTMLCanvasElement>('canvas');
const wrap = canvas.parentElement as HTMLElement;
const placeholder = $('placeholder');
const palette = $('palette');
const sizes = $('sizes');
const undoButton = $<HTMLButtonElement>('undo');
const clearButton = $<HTMLButtonElement>('clear');
const sendButton = $<HTMLButtonElement>('send');
const notice = $('notice');
const toApp = $('to-app');
const toAppBox = $<HTMLInputElement>('to-app-box');
const errorBox = $('error');

const context = canvas.getContext('2d')!;
const drawing = new Drawing();

// --- Tools -------------------------------------------------------------------

const COLORS = ['#16171a', '#e5383b', '#f7931e', '#f9c80e', '#2fa84f', '#2f80ed', '#8e44ec', '#ff6fa3'];
const SIZES = [
  { width: 0.008, dot: 6 },
  { width: 0.018, dot: 12 },
  { width: 0.04, dot: 20 },
];

let color = COLORS[0];
let width = SIZES[1].width;
let erasing = false;
let busy = false;

function radio(
  container: HTMLElement,
  className: string,
  label: string,
  selected: boolean,
  onSelect: () => void,
): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = className;
  button.setAttribute('role', 'radio');
  button.setAttribute('aria-label', label);
  button.setAttribute('aria-checked', String(selected));
  button.addEventListener('click', () => {
    for (const other of container.children) other.setAttribute('aria-checked', 'false');
    button.setAttribute('aria-checked', 'true');
    onSelect();
  });
  container.append(button);
  return button;
}

for (const value of COLORS) {
  const swatch = radio(palette, 'swatch', `${t.color} ${value}`, value === color, () => {
    color = value;
    erasing = false;
  });
  swatch.style.setProperty('--swatch', value);
}

const eraser = radio(palette, 'swatch eraser', t.eraser, false, () => {
  erasing = true;
});
eraser.innerHTML =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 21-4-4L14 6l6 6-9 9H7zM11 9l6 6M13 21h8"/></svg>';

for (const size of SIZES) {
  const button = radio(sizes, 'size', `${t.brush} ${size.dot}`, size.width === width, () => {
    width = size.width;
  });
  button.style.setProperty('--dot', `${size.dot}px`);
}

// --- Canvas ------------------------------------------------------------------

// Finished strokes are painted once onto an off-screen layer. A frame then
// costs one image copy plus the stroke in progress, however dense the drawing.
const baked = document.createElement('canvas');
const bakedContext = baked.getContext('2d')!;
let bakedCount = -1;
let side = 0;
let frame = 0;

function layout(): void {
  const next = Math.floor(Math.min(wrap.clientWidth, wrap.clientHeight));
  if (next <= 0 || next === side) return;
  side = next;
  const ratio = window.devicePixelRatio || 1;
  canvas.style.width = canvas.style.height = `${side}px`;
  canvas.width = canvas.height = baked.width = baked.height = Math.round(side * ratio);
  bakedCount = -1; // resizing clears the layer
  paint();
}

function paintNow(): void {
  frame = 0;
  const finished = drawing.finished();
  if (finished.length !== bakedCount) {
    if (finished.length === bakedCount + 1) {
      // The common case, a stroke just ended: add only that one.
      renderStrokes(bakedContext, baked.width, finished.slice(-1));
    } else {
      render(bakedContext, baked.width, finished); // undo, clear, resize
    }
    bakedCount = finished.length;
  }
  context.drawImage(baked, 0, 0);
  const current = drawing.inProgress();
  if (current) renderStrokes(context, canvas.width, [current]);
}

/** Repaints on the next frame; many pointer events in one frame cost one repaint. */
function paint(): void {
  if (!frame) frame = requestAnimationFrame(paintNow);
  const empty = drawing.isEmpty;
  placeholder.hidden = !empty;
  undoButton.disabled = clearButton.disabled = empty || busy;
  sendButton.disabled = busy;
}

function toPoint(event: PointerEvent) {
  const rect = canvas.getBoundingClientRect();
  return { x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height };
}

let activePointer: number | null = null;

canvas.addEventListener('pointerdown', (event) => {
  if (busy || activePointer !== null) return;
  activePointer = event.pointerId;
  canvas.setPointerCapture(event.pointerId);
  hideError();
  // The eraser paints with the background color; thicker, as erasers are.
  drawing.begin(toPoint(event), erasing ? BACKGROUND : color, erasing ? width * 2.5 : width);
  paint();
});

canvas.addEventListener('pointermove', (event) => {
  if (event.pointerId !== activePointer) return;
  // Coalesced events keep fast strokes smooth on high-frequency touch screens.
  const events = event.getCoalescedEvents?.() ?? [];
  let changed = false;
  for (const e of events.length ? events : [event]) changed = drawing.extend(toPoint(e)) || changed;
  if (changed) paint();
});

function finishStroke(event: PointerEvent): void {
  if (event.pointerId !== activePointer) return;
  activePointer = null;
  drawing.end();
  paint();
}
canvas.addEventListener('pointerup', finishStroke);
canvas.addEventListener('pointercancel', finishStroke);

undoButton.addEventListener('click', () => {
  drawing.undo();
  paint();
});
clearButton.addEventListener('click', () => {
  drawing.clear();
  paint();
});

// --- Export and send ---------------------------------------------------------

const EXPORT_SIDE = 1024;

function exportJpeg(): Promise<Blob> {
  const output = document.createElement('canvas');
  output.width = output.height = EXPORT_SIDE;
  render(output.getContext('2d')!, EXPORT_SIDE, drawing.all());
  return new Promise((resolve, reject) => {
    output.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('export failed'))), 'image/jpeg', 0.9);
  });
}

function showError(message: string): void {
  errorBox.textContent = message;
  errorBox.hidden = false;
  telegram?.HapticFeedback?.notificationOccurred('error');
}

function hideError(): void {
  errorBox.hidden = true;
}

function setBusy(value: boolean): void {
  busy = value;
  sendButton.textContent = value ? t.sending : insideTelegram ? t.send : t.save;
  paint();
}

async function send(): Promise<void> {
  if (busy) return;
  hideError();
  if (drawing.isEmpty) return showError(t.emptyHint);

  setBusy(true);
  try {
    const jpeg = await exportJpeg();

    if (!insideTelegram || !telegram) {
      const link = document.createElement('a');
      link.href = URL.createObjectURL(jpeg);
      link.download = 'ryadom.jpg';
      link.click();
      URL.revokeObjectURL(link.href);
      return;
    }
    if (!apiUrl) return showError(t.notConfigured);

    const form = new FormData();
    form.set('initData', telegram.initData);
    form.set('image', jpeg, 'drawing.jpg');
    // Only when the person ticked it for this drawing.
    if (!toApp.hidden && toAppBox.checked) form.set('toApp', '1');

    let response: Response;
    try {
      response = await fetch(`${apiUrl}/telegram-draw`, { method: 'POST', body: form });
    } catch {
      return showError(t.errorNetwork);
    }
    const body: { mode?: string; messageId?: string; query?: string; error?: string } = await response
      .json()
      .catch(() => ({}));
    if (!response.ok) return showError(t[errorKey(body.error)]);

    telegram.HapticFeedback?.notificationOccurred('success');
    if (body.mode !== 'share') return telegram.close(); // the bot posted it to the chat

    const canShare = Boolean(telegram.shareMessage) && (telegram.isVersionAtLeast?.('8.0') ?? true);
    if (openedFromInlineMode && body.query) {
      // Opened from "@bot" in a chat: go back to that same chat.
      telegram.switchInlineQuery(body.query);
    } else if (canShare && body.messageId) {
      // Telegram shows its own chat picker and sends the drawing.
      telegram.shareMessage!(body.messageId, (sent) => {
        if (sent) telegram.close();
      });
    } else if (body.query) {
      // Older Telegram apps: pick a chat, then confirm the inline result.
      telegram.switchInlineQuery(body.query, ['users', 'groups']);
    }
  } catch {
    showError(t.errorGeneric);
  } finally {
    setBusy(false);
  }
}

sendButton.addEventListener('click', send);

// --- Start -------------------------------------------------------------------

document.documentElement.lang = t === messagesFor('be') ? 'be' : t === messagesFor('en') ? 'en' : 'ru';
placeholder.textContent = t.title;
undoButton.setAttribute('aria-label', t.undo);
clearButton.setAttribute('aria-label', t.clear);
if (!insideTelegram) {
  notice.textContent = t.browserHint;
  notice.hidden = false;
}

// A person who linked their Telegram to the app (and is in a couple) may send
// the drawing to their partner's app as well. Off unless ticked.
$('to-app-label').textContent = t.toApp;
if (insideTelegram && telegram && apiUrl) {
  const probe = new FormData();
  probe.set('initData', telegram.initData);
  probe.set('probe', '1');
  void fetch(`${apiUrl}/telegram-draw`, { method: 'POST', body: probe })
    .then((response) => (response.ok ? response.json() : null))
    .then((body: { linked?: boolean } | null) => {
      toApp.hidden = !body?.linked;
    })
    .catch(() => {});
}

telegram?.ready();
telegram?.expand();
telegram?.disableVerticalSwipes?.(); // otherwise a downward stroke closes the app

setBusy(false);
new ResizeObserver(layout).observe(wrap);
layout();

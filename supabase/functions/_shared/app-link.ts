// The bot's side of the link between Telegram and the app. Private chat only.
//
//   /start link_<code>  the person came from the app's "Link Telegram" button:
//                       the bot names the app account and asks to confirm
//   "✅ Привязать"       the confirmation (a button of the reply keyboard)
//   /note <text>        a note for the partner, as if sent from the app
//   /code               explains what a recovery code is and what asking costs
//   /newcode            issues a fresh recovery code
//   /unlink             forgets the link
//
// Answers are plain objects for sendMessage; the webhook sends them back in
// its response body.

import { issueRecoveryCode } from './account-key-handler.ts';
import { pushPost, rpc, type NotifyEnv } from './notify-handler.ts';
import { formatRecoveryCode } from './recovery-code.ts';

export type AppEnv = NotifyEnv;
export type Answer = { text: string; reply_markup?: Record<string, unknown>; parse_mode?: string };

export const CONFIRM_LINK = '✅ Привязать';
const NOTE_MAX = 500;
const REMOVE_KEYBOARD = { remove_keyboard: true };

type Account = { user_id: string; display_name: string; couple_id: string | null };

async function call<T>(app: AppEnv, name: string, args: Record<string, unknown>): Promise<T | null> {
  try {
    const response = await rpc(app, name, args);
    if (!response.ok) {
      console.error(`${name} ${response.status}: ${(await response.text()).slice(0, 300)}`);
      return null;
    }
    const text = await response.text();
    return text ? (JSON.parse(text) as T) : null;
  } catch (error) {
    console.error(`${name}: ${String(error)}`);
    return null;
  }
}

export const telegramAccount = async (app: AppEnv, telegramId: number): Promise<Account | null> =>
  (await call<Account[]>(app, 'telegram_account', { telegram: telegramId }))?.[0] ?? null;

const NOT_LINKED: Answer = {
  text: 'Этот Telegram не привязан к приложению «Рядом». Откройте в приложении Настройки → Telegram и нажмите «Привязать».',
};

/** Returns the bot's answer, or null when the message is not about the app link. */
export async function handleAppCommand(app: AppEnv, telegramId: number, text: string): Promise<Answer | null> {
  const trimmed = text.trim();
  const [first = '', ...rest] = trimmed.split(/\s+/);
  const command = first.startsWith('/') ? first.slice(1).split('@')[0].toLowerCase() : null;
  const argument = trimmed.slice(first.length).trim();

  if (command === 'start' && /^link_[0-9a-f]{32}$/.test(rest[0] ?? '')) {
    const name = await call<string>(app, 'telegram_link_start', { link_code: rest[0].slice(5), telegram: telegramId });
    if (!name) {
      return { text: 'Ссылка устарела или уже использована. Откройте в приложении Настройки → Telegram и нажмите «Привязать» ещё раз.' };
    }
    return {
      text:
        `Привязать этот Telegram к аккаунту «${name}» в приложении «Рядом»?\n\n` +
        'После этого вы сможете отправлять партнёру записки и рисунки отсюда и получить здесь код восстановления.\n\n' +
        'Если вы не нажимали «Привязать» в приложении сами, ничего не подтверждайте.',
      reply_markup: { keyboard: [[{ text: CONFIRM_LINK }]], resize_keyboard: true, one_time_keyboard: true },
    };
  }

  if (trimmed === CONFIRM_LINK) {
    const name = await call<string>(app, 'telegram_link_confirm', { telegram: telegramId });
    return {
      text: name
        ? `Готово: Telegram привязан к аккаунту «${name}».\n\n/note текст — записка партнёру\n/draw — рисунок (в окне рисования отметьте «Отправить и в Рядом»)\n/code — код восстановления\n/unlink — отвязать`
        : 'Подтверждать нечего: ссылка устарела. Нажмите «Привязать» в приложении ещё раз.',
      reply_markup: REMOVE_KEYBOARD,
    };
  }

  if (command === 'note') {
    const who = await telegramAccount(app, telegramId);
    if (!who) return NOT_LINKED;
    if (!who.couple_id) return { text: 'Сначала соединитесь с партнёром в приложении.' };
    if (!argument) return { text: 'Напишите текст после команды, например:\n/note Скучаю по тебе' };
    if (argument.length > NOTE_MAX) return { text: `Слишком длинно: в записке до ${NOTE_MAX} знаков.` };
    const postId = await call<string>(app, 'telegram_post', {
      telegram: telegramId,
      post_kind: 'note',
      post_body: argument,
      post_image: null,
    });
    if (!postId) return { text: 'Не получилось отправить. Попробуйте ещё раз чуть позже.' };
    await pushPost(app, postId, who.user_id).catch(() => null);
    return { text: 'Отправлено: записка появится у партнёра в приложении и на виджете.' };
  }

  if (command === 'code') {
    if (!(await telegramAccount(app, telegramId))) return NOT_LINKED;
    return {
      text:
        'Код восстановления нужен, чтобы войти в свой аккаунт «Рядом» на новом телефоне.\n\n' +
        'Важно: новый код отменяет прежний, а на всех телефонах придётся войти заново по новому коду. ' +
        'Просите его, только если телефон потерян или приложение переустановлено.\n\n' +
        'Чтобы получить код, отправьте /newcode',
    };
  }

  if (command === 'newcode') {
    const who = await telegramAccount(app, telegramId);
    if (!who) return NOT_LINKED;
    const code = await issueRecoveryCode(app, who.user_id);
    if (!code) return { text: 'Не получилось создать код. Попробуйте ещё раз чуть позже.' };
    return {
      text:
        `Код восстановления для аккаунта «${who.display_name}»:\n\n<code>${formatRecoveryCode(code)}</code>\n\n` +
        'В приложении на первом экране нажмите «У меня уже есть аккаунт» и введите его. ' +
        'После входа удалите это сообщение: с кодом можно войти в ваш аккаунт.',
      parse_mode: 'HTML',
    };
  }

  if (command === 'unlink') {
    const removed = await call<boolean>(app, 'telegram_unlink', { telegram: telegramId });
    return { text: removed ? 'Telegram отвязан от приложения «Рядом».' : NOT_LINKED.text, reply_markup: REMOVE_KEYBOARD };
  }

  return null;
}

/**
 * Puts a drawing made in the bot's Mini App into the couple's feed as well,
 * when the person asked for it. Returns false when it could not be done (not
 * linked, not in a couple, storage refused); the drawing still went to Telegram.
 */
export async function postDrawingToApp(app: AppEnv, telegramId: number, jpeg: Blob): Promise<boolean> {
  const who = await telegramAccount(app, telegramId);
  if (!who?.couple_id) return false;
  const path = `${who.couple_id}/tg-${Date.now().toString(36)}-${crypto.randomUUID().slice(0, 8)}.jpg`;
  try {
    const stored = await fetch(`${app.supabaseUrl}/storage/v1/object/media/${path}`, {
      method: 'POST',
      headers: { apikey: app.serviceKey, authorization: `Bearer ${app.serviceKey}`, 'content-type': 'image/jpeg' },
      body: jpeg,
    });
    if (!stored.ok) {
      console.error(`drawing upload ${stored.status}: ${(await stored.text()).slice(0, 300)}`);
      return false;
    }
  } catch (error) {
    console.error(`drawing upload: ${String(error)}`);
    return false;
  }
  const postId = await call<string>(app, 'telegram_post', {
    telegram: telegramId,
    post_kind: 'drawing',
    post_body: null,
    post_image: path,
  });
  // A file without a post is removed by the regular clean-up.
  if (!postId) return false;
  await pushPost(app, postId, who.user_id).catch(() => null);
  return true;
}

// Receives a finished drawing from the Mini App.
//
// Request:  POST multipart/form-data { initData: string, image: JPEG file }
// Request (probe): POST multipart/form-data { initData, probe: '1' }
// Response (probe): { linked: boolean }
// With toApp: '1' the drawing also goes into the couple's feed in the app
// (see app-link.ts); every response then carries toApp: boolean.
//
// Response: { mode: 'chat' }
//             The bot posted the drawing to the chat the link came from.
//           { mode: 'share', messageId, query }
//             The drawing is on Telegram's servers; the Mini App lets the user
//             send it: `messageId` for WebApp.shareMessage, `query` for
//             WebApp.switchInlineQuery.
//
// The caller is authenticated by Telegram's initData signature, not by a
// Supabase JWT (verify_jwt = false in supabase/config.toml). Nothing is stored
// on our side: the image goes straight to Telegram.

import { postDrawingToApp, telegramAccount, type AppEnv } from './app-link.ts';
import { callTelegram, type Env } from './env.ts';
import {
  displayName,
  INLINE_QUERY_PREFIX,
  isJpeg,
  verifyChatToken,
  verifyInitData,
} from './telegram.ts';

const MAX_IMAGE_BYTES = 1024 * 1024;
const INIT_DATA_MAX_AGE_SECONDS = 3 * 60 * 60;

const corsHeaders = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'POST, OPTIONS',
  'access-control-allow-headers': 'content-type, authorization, apikey',
};

function json(status: number, body: Record<string, unknown>): Response {
  return Response.json(body, { status, headers: corsHeaders });
}

type Membership = 'member' | 'not_member' | 'unknown';

async function membership(env: Env, chatId: number, userId: number): Promise<Membership> {
  if (chatId === userId) return 'member'; // private chat with the bot
  const response = await callTelegram(env, 'getChatMember', { chat_id: chatId, user_id: userId });
  // Telegram only guarantees this call when the bot is an admin of the chat.
  if (!response.ok) return 'unknown';
  const status = (response.result as { status?: string }).status;
  return status && status !== 'left' && status !== 'kicked' ? 'member' : 'not_member';
}

function photoForm(chatId: string | number, jpeg: Blob, caption?: string): FormData {
  const form = new FormData();
  form.set('chat_id', String(chatId));
  if (caption) form.set('caption', caption);
  form.set('photo', jpeg, 'drawing.jpg');
  return form;
}

export async function handleDraw(request: Request, env: Env, app: AppEnv | null = null): Promise<Response> {
  if (request.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  if (request.method !== 'POST') return json(405, { error: 'method_not_allowed' });

  // Refuse oversized uploads before reading them.
  const declared = Number(request.headers.get('content-length') ?? 0);
  if (declared > MAX_IMAGE_BYTES + 64 * 1024) return json(413, { error: 'image_too_large' });

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return json(400, { error: 'bad_request' });
  }

  const initData = form.get('initData');
  const image = form.get('image');
  const probe = form.get('probe') === '1';
  if (typeof initData !== 'string' || (!probe && !(image instanceof Blob))) {
    return json(400, { error: 'bad_request' });
  }

  const auth = await verifyInitData(initData, env.botToken, {
    maxAgeSeconds: INIT_DATA_MAX_AGE_SECONDS,
  });
  if (!auth.ok) return json(401, { error: `init_data_${auth.reason}` });

  // The Mini App asks on opening whether to offer "send to the app too":
  // only to a person who linked their Telegram and is in a couple.
  if (probe) {
    const who = app ? await telegramAccount(app, auth.data.user.id) : null;
    return json(200, { linked: Boolean(who?.couple_id) });
  }
  if (!(image instanceof Blob)) return json(400, { error: 'bad_request' });

  if (image.size > MAX_IMAGE_BYTES) return json(413, { error: 'image_too_large' });
  const bytes = new Uint8Array(await image.arrayBuffer());
  if (!isJpeg(bytes)) return json(415, { error: 'not_a_jpeg' });
  const jpeg = new Blob([bytes], { type: 'image/jpeg' });

  const { user, startParam } = auth.data;

  // Asked for per drawing, never by default: what is drawn for a group chat
  // must not land in the partner's feed by surprise.
  const wantsApp = form.get('toApp') === '1';
  const toApp = wantsApp && app ? await postDrawingToApp(app, user.id, jpeg) : false;
  const appResult = wantsApp ? { toApp } : {};

  // Opened from a chat link: the bot posts the drawing to that chat.
  if (startParam) {
    const chat = await verifyChatToken(startParam, env.botToken);
    if (!chat.ok) return json(403, { error: `chat_link_${chat.reason}` });

    const state = await membership(env, chat.chatId, user.id);
    if (state === 'not_member') return json(403, { error: 'not_a_chat_member' });
    if (state === 'member') {
      const sent = await callTelegram(
        env,
        'sendPhoto',
        photoForm(chat.chatId, jpeg, `🎨 ${displayName(user)}`),
      );
      if (!sent.ok) {
        console.error('sendPhoto failed', sent.description);
        return json(502, { error: 'telegram_send_failed' });
      }
      return json(200, { mode: 'chat', ...appResult });
    }
    // Membership could not be checked (the bot is not an admin there). Never
    // post blindly: fall through and let the user send the drawing themselves.
  }

  // The user sends it themselves. Upload to the private storage channel to get
  // a Telegram file id, then prepare a message only this user can send.
  if (!env.storageChatId) return json(503, { error: 'not_configured' });

  const stored = await callTelegram(env, 'sendPhoto', photoForm(env.storageChatId, jpeg));
  const sizes = (stored.result as { photo?: { file_id: string }[] } | undefined)?.photo;
  const fileId = sizes?.[sizes.length - 1]?.file_id;
  if (!stored.ok || !fileId) {
    console.error('upload to storage channel failed', stored.description);
    return json(502, { error: 'telegram_send_failed' });
  }

  const prepared = await callTelegram(env, 'savePreparedInlineMessage', {
    user_id: user.id,
    result: { type: 'photo', id: crypto.randomUUID(), photo_file_id: fileId },
    allow_user_chats: true,
    allow_group_chats: true,
  });
  const messageId = (prepared.result as { id?: string } | undefined)?.id;
  if (!prepared.ok || !messageId) {
    console.error('savePreparedInlineMessage failed', prepared.description);
    return json(502, { error: 'telegram_send_failed' });
  }

  return json(200, { mode: 'share', messageId, query: `${INLINE_QUERY_PREFIX}${fileId}`, ...appResult });
}

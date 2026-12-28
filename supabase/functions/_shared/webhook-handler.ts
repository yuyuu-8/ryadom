// Telegram bot webhook.
//
//   /draw (or /start) in a group or private chat -> a button that opens the
//                                                   drawing Mini App for this chat
//   inline query "@bot"                          -> a "Draw" button above the results
//   inline query "@bot d_<file id>"              -> the finished drawing, ready to send
//   "/id" posted in a channel                    -> that channel's id (for setup)
//
// In a private chat the bot also connects Telegram with the app (see
// app-link.ts): /start link_<code>, /note, /code, /newcode, /unlink.
//
// Replies are returned in the webhook response body, so no outbound request to
// Telegram is needed here.

import { handleAppCommand, type AppEnv } from './app-link.ts';
import type { Env } from './env.ts';
import {
  createChatToken,
  parseCommand,
  parseDrawingQuery,
  timingSafeEqual,
} from './telegram.ts';


type Update = {
  message?: {
    chat: { id: number; type: string };
    from?: { id: number };
    text?: string;
    message_thread_id?: number;
    is_topic_message?: boolean;
  };
  channel_post?: { chat: { id: number }; text?: string };
  inline_query?: { id: string; query: string };
};

function reply(method: string, payload: Record<string, unknown>): Response {
  return Response.json({ method, ...payload });
}

const ok = () => new Response('ok');

export async function handleWebhook(request: Request, env: Env, app: AppEnv | null = null): Promise<Response> {
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 });

  const secret = request.headers.get('x-telegram-bot-api-secret-token') ?? '';
  if (!timingSafeEqual(secret, env.webhookSecret)) {
    return new Response('Forbidden', { status: 403 });
  }

  let update: Update;
  try {
    update = await request.json();
  } catch {
    return new Response('Bad request', { status: 400 });
  }

  if (update.inline_query) {
    const fileId = parseDrawingQuery(update.inline_query.query);
    const results = fileId
      ? [
          {
            type: 'photo',
            // Result ids are limited to 64 bytes; the tail of a file id is unique enough.
            id: fileId.slice(-48),
            photo_file_id: fileId,
            title: 'Отправить рисунок',
          },
        ]
      : [];
    return reply('answerInlineQuery', {
      inline_query_id: update.inline_query.id,
      results,
      cache_time: 0,
      is_personal: true,
      // `from=inline` tells the Mini App to return to this same chat afterwards.
      button: { text: '🎨 Нарисовать', web_app: { url: `${env.miniAppUrl}/?from=inline` } },
    });
  }

  // Setup helper: the storage channel's id is needed as a secret, and Telegram
  // does not show it anywhere. Posting "/id" in the channel makes the bot say it.
  const post = update.channel_post;
  if (post) {
    if (post.text?.trim() !== '/id') return ok();
    return reply('sendMessage', { chat_id: post.chat.id, text: `ID этого канала: ${post.chat.id}` });
  }

  const message = update.message;
  if (!message) return ok();

  // Everything that touches an app account happens in a private chat only:
  // a recovery code or a note must never be handled in front of a group.
  if (app && message.chat.type === 'private' && message.from && message.text) {
    const answer = await handleAppCommand(app, message.from.id, message.text);
    if (answer) return reply('sendMessage', { chat_id: message.chat.id, ...answer });
  }

  const command = parseCommand(message.text, env.botUsername);
  if (command === 'draw' || command === 'start') {
    const token = await createChatToken(message.chat.id, env.botToken);
    const isGroup = message.chat.type !== 'private';
    return reply('sendMessage', {
      chat_id: message.chat.id,
      // Answer in the same forum topic the command came from.
      ...(message.is_topic_message && message.message_thread_id
        ? { message_thread_id: message.message_thread_id }
        : {}),
      text: isGroup
        ? 'Нажмите кнопку, нарисуйте что-нибудь — рисунок появится в этом чате.'
        : 'Нажмите кнопку и нарисуйте что-нибудь — я пришлю рисунок сюда.\n\n' +
          'Чтобы отправить рисунок в переписку с любимым человеком, наберите там ' +
          `@${env.botUsername} и нажмите «Нарисовать».`,
      reply_markup: {
        inline_keyboard: [
          [{ text: '🎨 Нарисовать', url: `https://t.me/${env.botUsername}?startapp=${token}` }],
        ],
      },
    });
  }

  return ok();
}

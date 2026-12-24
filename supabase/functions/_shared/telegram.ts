// Pure Telegram helpers shared by the edge functions.
// Only WebCrypto and standard globals are used, so the same file runs in Deno
// (Supabase Edge Functions) and in Node (unit tests).

const encoder = new TextEncoder();

async function hmacSha256(key: Uint8Array | string, message: string): Promise<Uint8Array> {
  const rawKey = typeof key === 'string' ? encoder.encode(key) : key;
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    rawKey as BufferSource,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign('HMAC', cryptoKey, encoder.encode(message));
  return new Uint8Array(signature);
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Compares two strings without leaking where they differ. */
export function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// ---------------------------------------------------------------------------
// Mini App initData
// https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
// ---------------------------------------------------------------------------

export type TelegramUser = {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
  language_code?: string;
};

export type InitData = {
  user: TelegramUser;
  authDate: number;
  startParam?: string;
  chatType?: string;
};

export type InitDataResult =
  | { ok: true; data: InitData }
  | { ok: false; reason: 'malformed' | 'bad_signature' | 'expired' };

/** Signs a set of initData fields the way Telegram does. Used by tests. */
export async function signInitData(
  fields: Record<string, string>,
  botToken: string,
): Promise<string> {
  const params = new URLSearchParams(fields);
  params.set('hash', await initDataHash(fields, botToken));
  return params.toString();
}

async function initDataHash(fields: Record<string, string>, botToken: string): Promise<string> {
  const dataCheckString = Object.keys(fields)
    .sort()
    .map((key) => `${key}=${fields[key]}`)
    .join('\n');
  const secretKey = await hmacSha256('WebAppData', botToken);
  return toHex(await hmacSha256(secretKey, dataCheckString));
}

export async function verifyInitData(
  initData: string,
  botToken: string,
  options: { maxAgeSeconds?: number; now?: number } = {},
): Promise<InitDataResult> {
  const maxAgeSeconds = options.maxAgeSeconds ?? 24 * 60 * 60;
  const now = options.now ?? Math.floor(Date.now() / 1000);

  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash) return { ok: false, reason: 'malformed' };

  const fields: Record<string, string> = {};
  for (const [key, value] of params) {
    if (key !== 'hash') fields[key] = value;
  }

  const expected = await initDataHash(fields, botToken);
  if (!timingSafeEqual(expected, hash.toLowerCase())) return { ok: false, reason: 'bad_signature' };

  const authDate = Number(fields.auth_date);
  if (!Number.isInteger(authDate)) return { ok: false, reason: 'malformed' };
  if (now - authDate > maxAgeSeconds) return { ok: false, reason: 'expired' };

  let user: TelegramUser;
  try {
    user = JSON.parse(fields.user ?? '');
  } catch {
    return { ok: false, reason: 'malformed' };
  }
  if (!user || typeof user.id !== 'number') return { ok: false, reason: 'malformed' };

  return {
    ok: true,
    data: { user, authDate, startParam: fields.start_param, chatType: fields.chat_type },
  };
}

// ---------------------------------------------------------------------------
// Chat link token
//
// A Mini App opened from a group never learns the chat id, so the bot puts a
// signed, expiring chat id into the link (`?startapp=<token>`). Allowed
// characters in a start parameter are A-Z, a-z, 0-9, _ and -.
// ---------------------------------------------------------------------------

const CHAT_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60;

async function chatTokenSignature(chatId: number, expiresAt: number, botToken: string) {
  const key = await hmacSha256(botToken, 'ryadom-chat-link');
  const signature = await hmacSha256(key, `${chatId}:${expiresAt}`);
  return toBase64Url(signature).slice(0, 22);
}

export async function createChatToken(
  chatId: number,
  botToken: string,
  options: { now?: number; ttlSeconds?: number } = {},
): Promise<string> {
  const now = options.now ?? Math.floor(Date.now() / 1000);
  const expiresAt = now + (options.ttlSeconds ?? CHAT_TOKEN_TTL_SECONDS);
  const sign = chatId < 0 ? 'n' : 'p';
  const signature = await chatTokenSignature(chatId, expiresAt, botToken);
  return `${sign}${Math.abs(chatId).toString(36)}.${expiresAt.toString(36)}.${signature}`.replace(
    /\./g,
    '__',
  );
}

export type ChatTokenResult =
  | { ok: true; chatId: number }
  | { ok: false; reason: 'malformed' | 'bad_signature' | 'expired' };

export async function verifyChatToken(
  token: string,
  botToken: string,
  options: { now?: number } = {},
): Promise<ChatTokenResult> {
  const now = options.now ?? Math.floor(Date.now() / 1000);
  // The signature is base64url and may itself contain "__", so split off the
  // first two fields only.
  const match = /^([np])([0-9a-z]+)__([0-9a-z]+)__([A-Za-z0-9_-]{22})$/.exec(token);
  if (!match) return { ok: false, reason: 'malformed' };

  const [, sign, idPart, expiresPart, signature] = match;
  const absolute = parseInt(idPart, 36);
  const expiresAt = parseInt(expiresPart, 36);
  if (!Number.isSafeInteger(absolute) || !Number.isSafeInteger(expiresAt)) {
    return { ok: false, reason: 'malformed' };
  }
  const chatId = sign === 'n' ? -absolute : absolute;

  const expected = await chatTokenSignature(chatId, expiresAt, botToken);
  if (!timingSafeEqual(expected, signature)) return { ok: false, reason: 'bad_signature' };
  if (now > expiresAt) return { ok: false, reason: 'expired' };

  return { ok: true, chatId };
}

// ---------------------------------------------------------------------------
// Small parsing helpers
// ---------------------------------------------------------------------------

/** Returns the command name for "/draw", "/draw@MyBot args"; null otherwise. */
export function parseCommand(text: string | undefined, botUsername: string): string | null {
  if (!text) return null;
  const match = /^\/([a-z0-9_]+)(?:@([A-Za-z0-9_]+))?(?:\s|$)/i.exec(text);
  if (!match) return null;
  if (match[2] && match[2].toLowerCase() !== botUsername.toLowerCase()) return null;
  return match[1].toLowerCase();
}

export const INLINE_QUERY_PREFIX = 'd_';

// Telegram file ids are base64url strings; real ones are well over 20 characters.
const FILE_ID_PATTERN = /^[A-Za-z0-9_-]{20,200}$/;

/**
 * Extracts a Telegram file id from an inline query like "d_<file id>".
 * File ids are only valid for the bot that received the file, so the query
 * can only ever resolve to a drawing uploaded through this bot.
 */
export function parseDrawingQuery(query: string): string | null {
  const trimmed = query.trim();
  if (!trimmed.startsWith(INLINE_QUERY_PREFIX)) return null;
  const fileId = trimmed.slice(INLINE_QUERY_PREFIX.length);
  return FILE_ID_PATTERN.test(fileId) ? fileId : null;
}

export function isJpeg(bytes: Uint8Array): boolean {
  return bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

export function displayName(user: TelegramUser): string {
  return [user.first_name, user.last_name].filter(Boolean).join(' ').trim() || 'Кто-то';
}

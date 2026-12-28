// Tells the partner's phone that something new arrived, so its home screen
// widget can be redrawn while the app is closed.
//
// Request:  POST { postId } for a new post, or { removedPostId } for a post
//           that was just deleted, with the sender's Supabase session in the
//           Authorization header (the app calls this right after posting).
// Response: { sent: number }
//
// A photo or drawing travels as a short-lived link to the private file; the
// phone downloads it. The call also removes image files left without a post.
//
// The sender is identified by asking Supabase Auth who the session belongs
// to. The database then decides whether there is anything to deliver: only a
// fresh post, written by that sender, in a couple that is still together.

import { parseServiceAccount, sendData, type ServiceAccount } from './fcm.ts';

declare const Deno: { env: { get(name: string): string | undefined } };

export type NotifyEnv = {
  supabaseUrl: string;
  anonKey: string;
  serviceKey: string;
  /** Null until the Firebase key is configured: then nothing is sent. */
  firebase: ServiceAccount | null;
};

export function loadNotifyEnv(): NotifyEnv {
  const required = (name: string) => {
    const value = Deno.env.get(name);
    if (!value) throw new Error(`Missing environment variable ${name}`);
    return value;
  };
  return {
    supabaseUrl: required('SUPABASE_URL').replace(/\/$/, ''),
    anonKey: required('SUPABASE_ANON_KEY'),
    serviceKey: required('SUPABASE_SERVICE_ROLE_KEY'),
    firebase: parseServiceAccount(Deno.env.get('FIREBASE_SERVICE_ACCOUNT_B64')),
  };
}

const corsHeaders = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'POST, OPTIONS',
  'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info',
};

export const json = (status: number, body: Record<string, unknown>) => Response.json(body, { status, headers: corsHeaders });

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** FCM allows 4 KB per message; a note is cut to fit a widget anyway. */
const MAX_BODY_CHARS = 300;

type Target = { token: string; author_name: string; kind: string; body: string | null; image_path: string | null };

export const BUCKET = 'media';
/** The phone downloads the image right after the message arrives. */
const IMAGE_LINK_SECONDS = 3600;
/** How many leftover files one call may remove; see orphan_media in the database. */
const SWEEP_BATCH = 50;

export const serviceHeaders = (env: NotifyEnv) => ({
  apikey: env.serviceKey,
  authorization: `Bearer ${env.serviceKey}`,
  'content-type': 'application/json',
});

/** A short-lived link to a private image, or null when it cannot be made. */
async function signImage(env: NotifyEnv, path: string): Promise<string | null> {
  try {
    const response = await fetch(`${env.supabaseUrl}/storage/v1/object/sign/${BUCKET}/${path}`, {
      method: 'POST',
      headers: serviceHeaders(env),
      body: JSON.stringify({ expiresIn: IMAGE_LINK_SECONDS }),
    });
    if (!response.ok) return null;
    const signed = ((await response.json()) as { signedURL?: string }).signedURL;
    return signed ? `${env.supabaseUrl}/storage/v1${signed}` : null;
  } catch {
    return null;
  }
}

/**
 * Removes image files that no post points at any more (erased posts, purged
 * couples, deleted accounts). It runs here because this function is called
 * on every post and already holds the server key; a failure only means the
 * files wait for the next call.
 */
export async function sweepOrphanImages(env: NotifyEnv): Promise<number> {
  try {
    const found = await rpc(env, 'orphan_media', { max_files: SWEEP_BATCH });
    if (!found.ok) return 0;
    const names = ((await found.json()) as { name: string }[]).map((row) => row.name);
    if (names.length === 0) return 0;
    const removed = await fetch(`${env.supabaseUrl}/storage/v1/object/${BUCKET}`, {
      method: 'DELETE',
      headers: serviceHeaders(env),
      body: JSON.stringify({ prefixes: names }),
    });
    return removed.ok ? names.length : 0;
  } catch {
    return 0;
  }
}

export async function rpc(env: NotifyEnv, name: string, args: Record<string, unknown>): Promise<Response> {
  return fetch(`${env.supabaseUrl}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: serviceHeaders(env),
    body: JSON.stringify(args),
  });
}

/**
 * A post was deleted: the partner's phones take it off the widget if it is
 * what they show. The post is gone, so there is nothing to check it against;
 * the notice goes only to the sender's own partner and carries just the id.
 */
async function notifyRemoved(env: NotifyEnv, senderId: string, removedPostId: string): Promise<Response> {
  if (!env.firebase) return json(200, { sent: 0, reason: 'not_configured' });
  const found = await rpc(env, 'partner_tokens', { author: senderId });
  if (!found.ok) {
    console.error(`partner_tokens ${found.status}: ${(await found.text()).slice(0, 300)}`);
    return json(502, { error: 'lookup_failed' });
  }
  let sent = 0;
  for (const { token } of (await found.json()) as { token: string }[]) {
    // No collapse key: a later post must not replace this message on a phone
    // that was offline, or the deleted post's notification would stay.
    const result = await sendData(env.firebase, token, { type: 'removed', post: removedPostId });
    if (result === 'sent') sent++;
    if (result === 'gone') await rpc(env, 'forget_device', { device_token: token });
  }
  await sweepOrphanImages(env);
  return json(200, { sent });
}

/**
 * The sender's mood or animal, or the couple's colour, changed: the partner's small widgets follow
 * while their app is closed. Silent on the phone. Only the newest matters, so
 * these messages replace one another while a phone is offline.
 */
async function notifyMood(env: NotifyEnv, senderId: string): Promise<Response> {
  if (!env.firebase) return json(200, { sent: 0, reason: 'not_configured' });
  const [found, profile, couple] = await Promise.all([
    rpc(env, 'partner_tokens', { author: senderId }),
    fetch(`${env.supabaseUrl}/rest/v1/profiles?id=eq.${senderId}&select=animal,mood,status,mood_at`, {
      headers: serviceHeaders(env),
    }),
    // The couple's colour rides along, so the partner's widgets change colour too.
    fetch(`${env.supabaseUrl}/rest/v1/couples?ended_at=is.null&or=(user_a.eq.${senderId},user_b.eq.${senderId})&select=color`, {
      headers: serviceHeaders(env),
    }),
  ]);
  if (!found.ok || !profile.ok) return json(502, { error: 'lookup_failed' });
  const color = couple.ok ? (((await couple.json()) as { color: string | null }[])[0]?.color ?? '') : null;
  const row = ((await profile.json()) as { animal: string | null; mood: string | null; status: string | null; mood_at: string | null }[])[0];
  if (!row) return json(200, { sent: 0 });
  const data = {
    type: 'mood',
    animal: row.animal ?? '',
    mood: row.mood ?? '',
    status: (row.status ?? '').slice(0, 60),
    at: row.mood_at ? String(new Date(row.mood_at).getTime()) : '0',
    // Left out when it could not be read: the phone then keeps the colour it has.
    ...(color === null ? {} : { color }),
  };
  let sent = 0;
  for (const { token } of (await found.json()) as { token: string }[]) {
    const result = await sendData(env.firebase, token, data, 'mood');
    if (result === 'sent') sent++;
    if (result === 'gone') await rpc(env, 'forget_device', { device_token: token });
  }
  return json(200, { sent });
}

/**
 * Sends a fresh post to the partner's phones. The database decides whether
 * there is anyone to send to (see push_targets). Returns how many phones were
 * reached, or null when the lookup failed. Also used by the Telegram bot and
 * by the delivery of scheduled notes, which post in a person's name.
 */
export async function pushPost(env: NotifyEnv, postId: string, senderId: string): Promise<number | null> {
  if (!env.firebase) return 0;
  const firebase = env.firebase;
  const found = await rpc(env, 'push_targets', { post: postId, author: senderId });
  if (!found.ok) {
    console.error(`push_targets ${found.status}: ${(await found.text()).slice(0, 300)}`);
    return null;
  }
  const targets = (await found.json()) as Target[];

  // One link serves every phone of the partner.
  // Only pictures: a voice note is played in the app, the phone shows a line of text.
  const imagePath =
    targets.find((target) => target.image_path && (target.kind === 'photo' || target.kind === 'drawing'))?.image_path ?? null;
  const image = imagePath ? await signImage(env, imagePath) : null;

  let sent = 0;
  for (const target of targets) {
    const result = await sendData(firebase, target.token, {
      type: 'post',
      post: postId,
      kind: target.kind,
      body: (target.body ?? '').slice(0, MAX_BODY_CHARS),
      author: target.author_name,
      // Without a link the phone shows "sent a photo" as text.
      ...(image ? { image } : {}),
    }, 'post');
    if (result === 'sent') sent++;
    if (result === 'gone') await rpc(env, 'forget_device', { device_token: target.token });
  }
  return sent;
}

export async function handleNotify(request: Request, env: NotifyEnv): Promise<Response> {
  if (request.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  if (request.method !== 'POST') return json(405, { error: 'method_not_allowed' });

  const session = request.headers.get('authorization') ?? '';
  if (!/^Bearer \S+$/.test(session)) return json(401, { error: 'not_signed_in' });

  let postId: unknown;
  let removedPostId: unknown;
  let mood: unknown;
  try {
    ({ postId, removedPostId, mood } = (await request.json()) as { postId?: unknown; removedPostId?: unknown; mood?: unknown });
  } catch {
    return json(400, { error: 'bad_request' });
  }
  // A third kind of notice: "my mood or animal changed". It names nothing,
  // the server reads what to say from the sender's own profile.
  const aboutMood = mood === true && postId === undefined && removedPostId === undefined;
  const isId = (value: unknown): value is string => typeof value === 'string' && UUID.test(value);
  // Exactly one of the two: a new post, or a post that was just deleted.
  if (!aboutMood && isId(postId) === isId(removedPostId)) return json(400, { error: 'bad_request' });
  if (mood !== undefined && !aboutMood) return json(400, { error: 'bad_request' });
  if ((postId !== undefined && !isId(postId)) || (removedPostId !== undefined && !isId(removedPostId))) {
    return json(400, { error: 'bad_request' });
  }

  const who = await fetch(`${env.supabaseUrl}/auth/v1/user`, {
    headers: { apikey: env.anonKey, authorization: session },
  });
  if (!who.ok) return json(401, { error: 'not_signed_in' });
  const senderId = ((await who.json()) as { id?: string }).id;
  if (!senderId) return json(401, { error: 'not_signed_in' });

  if (!env.firebase) return json(200, { sent: 0, reason: 'not_configured' });

  if (aboutMood) return notifyMood(env, senderId);
  if (isId(removedPostId)) return notifyRemoved(env, senderId, removedPostId);
  if (!isId(postId)) return json(400, { error: 'bad_request' });

  const sent = await pushPost(env, postId, senderId);
  if (sent === null) return json(502, { error: 'lookup_failed' });
  await sweepOrphanImages(env);
  return json(200, { sent });
}

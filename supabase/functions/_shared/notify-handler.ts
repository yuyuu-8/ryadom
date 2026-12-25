// Tells the partner's phone that something new arrived, so its home screen
// widget can be redrawn while the app is closed.
//
// Request:  POST { postId } with the sender's Supabase session in the
//           Authorization header (the app calls this right after posting).
// Response: { sent: number }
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

const json = (status: number, body: Record<string, unknown>) => Response.json(body, { status, headers: corsHeaders });

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** FCM allows 4 KB per message; a note is cut to fit a widget anyway. */
const MAX_BODY_CHARS = 300;

type Target = { token: string; author_name: string; kind: string; body: string | null };

async function rpc(env: NotifyEnv, name: string, args: Record<string, unknown>): Promise<Response> {
  return fetch(`${env.supabaseUrl}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { apikey: env.serviceKey, authorization: `Bearer ${env.serviceKey}`, 'content-type': 'application/json' },
    body: JSON.stringify(args),
  });
}

export async function handleNotify(request: Request, env: NotifyEnv): Promise<Response> {
  if (request.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  if (request.method !== 'POST') return json(405, { error: 'method_not_allowed' });

  const session = request.headers.get('authorization') ?? '';
  if (!/^Bearer \S+$/.test(session)) return json(401, { error: 'not_signed_in' });

  let postId: unknown;
  try {
    postId = ((await request.json()) as { postId?: unknown }).postId;
  } catch {
    return json(400, { error: 'bad_request' });
  }
  if (typeof postId !== 'string' || !UUID.test(postId)) return json(400, { error: 'bad_request' });

  const who = await fetch(`${env.supabaseUrl}/auth/v1/user`, {
    headers: { apikey: env.anonKey, authorization: session },
  });
  if (!who.ok) return json(401, { error: 'not_signed_in' });
  const senderId = ((await who.json()) as { id?: string }).id;
  if (!senderId) return json(401, { error: 'not_signed_in' });

  if (!env.firebase) return json(200, { sent: 0, reason: 'not_configured' });

  const found = await rpc(env, 'push_targets', { post: postId, author: senderId });
  if (!found.ok) {
    console.error(`push_targets ${found.status}: ${(await found.text()).slice(0, 300)}`);
    return json(502, { error: 'lookup_failed' });
  }
  const targets = (await found.json()) as Target[];

  let sent = 0;
  for (const target of targets) {
    const result = await sendData(env.firebase, target.token, {
      type: 'post',
      kind: target.kind,
      body: (target.body ?? '').slice(0, MAX_BODY_CHARS),
      author: target.author_name,
    });
    if (result === 'sent') sent++;
    if (result === 'gone') await rpc(env, 'forget_device', { device_token: target.token });
  }
  return json(200, { sent });
}

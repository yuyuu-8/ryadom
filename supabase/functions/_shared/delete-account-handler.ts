// Deletes the caller's account, from the app's settings.
//
// Request:  POST with the person's Supabase session in the Authorization
//           header. No body.
// Response: { deleted: true, removedFiles: number }
//
// The database does the deleting, in the person's own name: the function
// public.delete_account() removes the auth user, and the profile, the couple
// and all its posts go with it. This wrapper adds the two things SQL cannot:
//
// 1. Image files. They are listed before the deletion (afterwards nothing
//    says which folders were theirs) and removed right after it.
// 2. The partner's phone. It is told that the couple is over, so the home
//    screen widget stops showing words of a person who asked to be erased.
//
// Both are best effort after the point of no return: a file that stays is
// caught by the regular clean-up, and the partner's app finds out when it is
// next opened.

import { sendData } from './fcm.ts';
import { BUCKET, json, rpc, serviceHeaders, type NotifyEnv } from './notify-handler.ts';

/** How many files one request to the storage service removes. */
const REMOVE_BATCH = 100;

async function rows<T>(response: Promise<Response>, what: string): Promise<T[]> {
  try {
    const found = await response;
    if (found.ok) return (await found.json()) as T[];
    console.error(`${what} ${found.status}: ${(await found.text()).slice(0, 300)}`);
  } catch (error) {
    console.error(`${what}: ${String(error)}`);
  }
  return [];
}

async function removeFiles(env: NotifyEnv, names: string[]): Promise<number> {
  let removed = 0;
  for (let start = 0; start < names.length; start += REMOVE_BATCH) {
    const batch = names.slice(start, start + REMOVE_BATCH);
    try {
      const response = await fetch(`${env.supabaseUrl}/storage/v1/object/${BUCKET}`, {
        method: 'DELETE',
        headers: serviceHeaders(env),
        body: JSON.stringify({ prefixes: batch }),
      });
      if (response.ok) removed += batch.length;
    } catch {
      // Left for the regular clean-up.
    }
  }
  return removed;
}

export async function handleDeleteAccount(request: Request, env: NotifyEnv): Promise<Response> {
  if (request.method === 'OPTIONS') return json(200, {});
  if (request.method !== 'POST') return json(405, { error: 'method_not_allowed' });

  const session = request.headers.get('authorization') ?? '';
  if (!/^Bearer \S+$/.test(session)) return json(401, { error: 'not_signed_in' });

  const who = await fetch(`${env.supabaseUrl}/auth/v1/user`, {
    headers: { apikey: env.anonKey, authorization: session },
  });
  if (!who.ok) return json(401, { error: 'not_signed_in' });
  const personId = ((await who.json()) as { id?: string }).id;
  if (!personId) return json(401, { error: 'not_signed_in' });

  // Both lists have to be read while the couple still exists.
  const [files, phones] = await Promise.all([
    rows<{ name: string }>(rpc(env, 'account_media', { person: personId }), 'account_media'),
    rows<{ token: string }>(rpc(env, 'partner_tokens', { author: personId }), 'partner_tokens'),
  ]);

  // With the person's own session, so the database deletes exactly the
  // account the session belongs to.
  const deleted = await fetch(`${env.supabaseUrl}/rest/v1/rpc/delete_account`, {
    method: 'POST',
    headers: { apikey: env.anonKey, authorization: session, 'content-type': 'application/json' },
    body: '{}',
  });
  if (!deleted.ok) {
    console.error(`delete_account ${deleted.status}: ${(await deleted.text()).slice(0, 300)}`);
    return json(502, { error: 'delete_failed' });
  }

  const removedFiles = await removeFiles(env, files.map((file) => file.name));

  if (env.firebase) {
    for (const { token } of phones) {
      try {
        // No collapse key: it must arrive even if other messages are waiting.
        const result = await sendData(env.firebase, token, { type: 'ended' });
        if (result === 'gone') await rpc(env, 'forget_device', { device_token: token });
      } catch {
        // The partner's app finds out when it is next opened.
      }
    }
  }

  return json(200, { deleted: true, removedFiles });
}

// Gives the caller a recovery code for their account.
//
// Request:  POST with the person's Supabase session in the Authorization
//           header. No body.
// Response: { code }  — 20 characters, shown to the person once.
//
// People start without e-mail or phone, so there is nothing to "log in" with
// after a reinstall. This function gives the account a sign-in of its own: a
// made-up address plus a secret, both derived from the code (see
// recovery-code.ts). Nothing is mailed anywhere, and the code itself is not
// stored: only the usual password hash. Asking again replaces the old code.

import { json, serviceHeaders, type NotifyEnv } from './notify-handler.ts';
import { newRecoveryCode, recoveryCredentials } from './recovery-code.ts';

/**
 * Sets a fresh code on an account. Used here and by the Telegram bot, which
 * may issue a code to a person who linked their Telegram. Null on failure.
 *
 * In two steps, because of how the auth service treats a new secret: set by
 * the server alone, it signs the person out everywhere, the phone in their
 * hand included. Set with the person's own session, it keeps that session and
 * ends only the others. So the server sets the made-up address, and the
 * secret goes in with `session` when there is one. Without a session (the
 * bot) every phone is signed out: whoever asks the bot has no working phone,
 * or is taking the account back.
 */
export async function issueRecoveryCode(env: NotifyEnv, userId: string, session?: string): Promise<string | null> {
  const admin = (body: Record<string, unknown>) =>
    fetch(`${env.supabaseUrl}/auth/v1/admin/users/${userId}`, {
      method: 'PUT',
      headers: serviceHeaders(env),
      body: JSON.stringify(body),
    });

  // A second try only matters if the made-up address happens to be taken.
  for (let attempt = 0; attempt < 2; attempt++) {
    const code = newRecoveryCode();
    const { email, password } = recoveryCredentials(code)!;
    const named = await admin({ email, email_confirm: true });
    if (!named.ok) {
      console.error(`recovery code: address refused with ${named.status}`);
      if (named.status === 422) continue;
      return null;
    }
    const secret = session
      ? await fetch(`${env.supabaseUrl}/auth/v1/user`, {
          method: 'PUT',
          headers: { apikey: env.anonKey, authorization: session, 'content-type': 'application/json' },
          body: JSON.stringify({ password }),
        })
      : await admin({ password });
    // Never log the requests: they carry the secret.
    if (secret.ok) return code;
    console.error(`recovery code: secret refused with ${secret.status}`);
    return null;
  }
  return null;
}

export async function handleAccountKey(request: Request, env: NotifyEnv): Promise<Response> {
  if (request.method === 'OPTIONS') return json(200, {});
  if (request.method !== 'POST') return json(405, { error: 'method_not_allowed' });

  const session = request.headers.get('authorization') ?? '';
  if (!/^Bearer \S+$/.test(session)) return json(401, { error: 'not_signed_in' });
  const who = await fetch(`${env.supabaseUrl}/auth/v1/user`, {
    headers: { apikey: env.anonKey, authorization: session },
  });
  if (!who.ok) return json(401, { error: 'not_signed_in' });
  const userId = ((await who.json()) as { id?: string }).id;
  if (!userId) return json(401, { error: 'not_signed_in' });

  const code = await issueRecoveryCode(env, userId, session);
  if (!code) return json(502, { error: 'not_saved' });
  return json(200, { code });
}

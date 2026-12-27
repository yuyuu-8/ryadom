// Sends data messages through Firebase Cloud Messaging (HTTP v1 API).
//
// Google wants a short-lived access token, obtained by signing a small JWT
// with the service account's private key. No SDK is needed for that.

export type ServiceAccount = { project_id: string; client_email: string; private_key: string };

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';

/** Reads the service account JSON from its base64 form; null when unusable. */
export function parseServiceAccount(base64: string | undefined): ServiceAccount | null {
  if (!base64) return null;
  try {
    const account = JSON.parse(new TextDecoder().decode(fromBase64(base64)));
    if (
      typeof account.project_id === 'string' &&
      typeof account.client_email === 'string' &&
      typeof account.private_key === 'string'
    ) {
      return account;
    }
  } catch {
    // fall through
  }
  return null;
}

function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  const binary = atob(text.replace(/\s+/g, ''));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function base64Url(input: Uint8Array | string): string {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** The signed request Google exchanges for an access token. */
export async function signAssertion(account: ServiceAccount, nowSeconds: number): Promise<string> {
  const pem = account.private_key.replace(/-----(BEGIN|END) PRIVATE KEY-----/g, '');
  const key = await crypto.subtle.importKey(
    'pkcs8',
    fromBase64(pem),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = base64Url(
    JSON.stringify({
      iss: account.client_email,
      scope: SCOPE,
      aud: TOKEN_URL,
      iat: nowSeconds,
      exp: nowSeconds + 3600,
    }),
  );
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(`${header}.${claims}`));
  return `${header}.${claims}.${base64Url(new Uint8Array(signature))}`;
}

// A function instance lives for a while; reuse the token between requests.
let cached: { email: string; token: string; expiresAt: number } | null = null;

export function forgetAccessToken(): void {
  cached = null;
}

export async function accessToken(account: ServiceAccount): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  if (cached && cached.email === account.client_email && cached.expiresAt > now + 60) return cached.token;

  const response = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: await signAssertion(account, now),
    }),
  });
  const body = (await response.json()) as { access_token?: string; expires_in?: number };
  if (!response.ok || !body.access_token) throw new Error(`Google refused the service account (${response.status})`);
  cached = { email: account.client_email, token: body.access_token, expiresAt: now + (body.expires_in ?? 3600) };
  return cached.token;
}

export type SendResult = 'sent' | 'gone' | 'failed';

/**
 * Sends a data-only message: no notification is shown by the system, the app's
 * own service receives it and redraws the widget. High priority, so it gets
 * through while the phone is dozing. Messages with the same `collapseKey`
 * replace one another while a phone is offline, so it receives only the newest;
 * a message sent without one is always delivered.
 */
export async function sendData(
  account: ServiceAccount,
  deviceToken: string,
  data: Record<string, string>,
  collapseKey?: string,
): Promise<SendResult> {
  const response = await fetch(`https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`, {
    method: 'POST',
    headers: { authorization: `Bearer ${await accessToken(account)}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      message: {
        token: deviceToken,
        data,
        android: { priority: 'HIGH', ttl: '86400s', ...(collapseKey ? { collapse_key: collapseKey } : {}) },
      },
    }),
  });
  if (response.ok) return 'sent';
  const text = await response.text();
  // The app was uninstalled or the token rotated: stop using it.
  if (response.status === 404 || text.includes('UNREGISTERED')) return 'gone';
  console.error(`FCM ${response.status}: ${text.slice(0, 300)}`);
  return 'failed';
}

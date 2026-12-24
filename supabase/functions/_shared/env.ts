// Runtime configuration of the edge functions. Values are set with
// `supabase secrets set` (see docs/telegram-setup.md).

declare const Deno: { env: { get(name: string): string | undefined } };

function required(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

export function loadEnv() {
  return {
    botToken: required('TELEGRAM_BOT_TOKEN'),
    botUsername: required('TELEGRAM_BOT_USERNAME').replace(/^@/, ''),
    webhookSecret: required('TELEGRAM_WEBHOOK_SECRET'),
    miniAppUrl: required('MINIAPP_URL').replace(/\/$/, ''),
    /**
     * A private channel where the bot is an admin. Drawings that the user
     * sends themselves are uploaded here first to obtain a Telegram file id;
     * nothing is stored outside Telegram. Optional for the webhook.
     */
    storageChatId: Deno.env.get('TELEGRAM_STORAGE_CHAT_ID') ?? '',
  };
}

export type Env = ReturnType<typeof loadEnv>;

export async function callTelegram(
  env: Env,
  method: string,
  body: Record<string, unknown> | FormData,
): Promise<{ ok: boolean; result?: unknown; description?: string }> {
  const isForm = body instanceof FormData;
  const response = await fetch(`https://api.telegram.org/bot${env.botToken}/${method}`, {
    method: 'POST',
    headers: isForm ? undefined : { 'content-type': 'application/json' },
    body: isForm ? body : JSON.stringify(body),
  });
  return await response.json();
}

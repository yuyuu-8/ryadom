import { loadEnv, type Env } from '../_shared/env.ts';
import { loadNotifyEnv, type NotifyEnv } from '../_shared/notify-handler.ts';
import { handleWebhook } from '../_shared/webhook-handler.ts';

declare const Deno: { serve(handler: (request: Request) => Promise<Response>): void };

Deno.serve(async (request) => {
  let env: Env;
  try {
    env = loadEnv();
  } catch (error) {
    console.error(String(error));
    // Answer 200 even when misconfigured: any other status makes Telegram
    // redeliver the same update over and over.
    return new Response('ok');
  }
  // The link with the app needs the project's own keys; without them the bot
  // still draws.
  let app: NotifyEnv | null = null;
  try {
    app = loadNotifyEnv();
  } catch (error) {
    console.error(String(error));
  }
  return handleWebhook(request, env, app);
});

import { loadEnv, type Env } from '../_shared/env.ts';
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
  return handleWebhook(request, env);
});

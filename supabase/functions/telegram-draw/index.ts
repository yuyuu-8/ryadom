import { handleDraw } from '../_shared/draw-handler.ts';
import { loadEnv, type Env } from '../_shared/env.ts';
import { loadNotifyEnv, type NotifyEnv } from '../_shared/notify-handler.ts';

declare const Deno: { serve(handler: (request: Request) => Promise<Response>): void };

Deno.serve(async (request) => {
  let env: Env;
  try {
    env = loadEnv();
  } catch (error) {
    console.error(String(error));
    return Response.json({ error: 'not_configured' }, { status: 503 });
  }
  let app: NotifyEnv | null = null;
  try {
    app = loadNotifyEnv();
  } catch (error) {
    console.error(String(error));
  }
  return handleDraw(request, env, app);
});

import { handleDraw } from '../_shared/draw-handler.ts';
import { loadEnv, type Env } from '../_shared/env.ts';

declare const Deno: { serve(handler: (request: Request) => Promise<Response>): void };

Deno.serve(async (request) => {
  let env: Env;
  try {
    env = loadEnv();
  } catch (error) {
    console.error(String(error));
    return Response.json({ error: 'not_configured' }, { status: 503 });
  }
  return handleDraw(request, env);
});

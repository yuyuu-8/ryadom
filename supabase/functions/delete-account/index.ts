import { handleDeleteAccount } from '../_shared/delete-account-handler.ts';
import { loadNotifyEnv, type NotifyEnv } from '../_shared/notify-handler.ts';

declare const Deno: { serve(handler: (request: Request) => Promise<Response>): void };

Deno.serve(async (request) => {
  let env: NotifyEnv;
  try {
    env = loadNotifyEnv();
  } catch (error) {
    console.error(String(error));
    return Response.json({ error: 'not_configured' }, { status: 503 });
  }
  return handleDeleteAccount(request, env);
});

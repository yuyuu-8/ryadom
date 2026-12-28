// Delivers scheduled notes whose time has come.
//
// Request:  POST, no body, no session. The database's scheduler calls this
//           once a minute while something is due (see kick_scheduled).
// Response: { delivered: number }
//
// There is nothing to protect with a secret: the database alone decides what
// is due (deliver_due), so a stranger calling this can at most make an
// already due note arrive a few seconds sooner.

import { json, pushPost, rpc, type NotifyEnv } from './notify-handler.ts';

export async function handleDeliver(request: Request, env: NotifyEnv): Promise<Response> {
  if (request.method === 'OPTIONS') return json(200, {});
  if (request.method !== 'POST') return json(405, { error: 'method_not_allowed' });

  const moved = await rpc(env, 'deliver_due', {});
  if (!moved.ok) {
    console.error(`deliver_due ${moved.status}: ${(await moved.text()).slice(0, 300)}`);
    return json(502, { error: 'delivery_failed' });
  }
  const posts = (await moved.json()) as { post_id: string; author_id: string }[];
  for (const post of posts) {
    // The note is in the feed already; a failed push only means the widget waits for the app.
    await pushPost(env, post.post_id, post.author_id).catch(() => null);
  }
  return json(200, { delivered: posts.length });
}

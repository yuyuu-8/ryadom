import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import { BackendError, type Backend, type BackendErrorCode, type Post, type Snapshot } from './types';

const KNOWN_ERRORS: BackendErrorCode[] = [
  'invite_not_found',
  'own_invite',
  'already_paired',
  'too_many_attempts',
  'date_in_future',
];

/** Turns a Supabase/PostgREST error into one of our error codes. */
export function toBackendError(error: { message?: string } | null | undefined): BackendError {
  const message = error?.message ?? '';
  const known = KNOWN_ERRORS.find((code) => message.includes(code));
  if (known) return new BackendError(known, message);
  if (/network|fetch|timeout/i.test(message)) return new BackendError('network', message);
  return new BackendError('unknown', message);
}

type PostRow = { id: string; author_id: string; kind: Post['kind']; body: string | null; created_at: string };

const toPost = (row: PostRow): Post => ({
  id: row.id,
  authorId: row.author_id,
  kind: row.kind,
  body: row.body,
  createdAt: row.created_at,
});

export function createSupabaseBackend(url: string, anonKey: string): Backend {
  const client: SupabaseClient = createClient(url, anonKey, {
    auth: { storage: AsyncStorage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false },
  });

  let userId: string | null = null;
  let coupleId: string | null = null;

  async function signIn(): Promise<string> {
    const { data: existing } = await client.auth.getSession();
    if (existing.session) return existing.session.user.id;
    // First launch: an anonymous account, no e-mail or phone needed.
    const { data, error } = await client.auth.signInAnonymously();
    if (error || !data.user) throw toBackendError(error);
    return data.user.id;
  }

  async function rpc(name: string, args?: Record<string, unknown>) {
    const { data, error } = await client.rpc(name, args);
    if (error) throw toBackendError(error);
    return data;
  }

  return {
    isDemo: false,

    async load(): Promise<Snapshot> {
      const id = await signIn();
      userId = id;

      const [profile, couple, invite] = await Promise.all([
        client.from('profiles').select('display_name').eq('id', id).maybeSingle(),
        client.from('couples').select('id, user_a, user_b, together_since').is('ended_at', null).maybeSingle(),
        client.from('invites').select('code, expires_at').gt('expires_at', new Date().toISOString()).maybeSingle(),
      ]);
      const failed = profile.error ?? couple.error ?? invite.error;
      if (failed) throw toBackendError(failed);

      coupleId = couple.data?.id ?? null;
      let partnerName = '';
      if (couple.data) {
        const partnerId = couple.data.user_a === id ? couple.data.user_b : couple.data.user_a;
        const partner = await client.from('profiles').select('display_name').eq('id', partnerId).maybeSingle();
        if (partner.error) throw toBackendError(partner.error);
        partnerName = partner.data?.display_name ?? '';
      }

      return {
        me: { id, name: profile.data?.display_name ?? null },
        couple: couple.data
          ? { id: couple.data.id, partnerName, togetherSince: couple.data.together_since }
          : null,
        invite: invite.data ? { code: invite.data.code, expiresAt: invite.data.expires_at } : null,
      };
    },

    async saveName(name) {
      if (!userId) userId = await signIn();
      // Not an upsert: people may only change display_name, and an upsert
      // also rewrites the id column, which the database refuses.
      await rpc('set_my_name', { new_name: name.trim() });
    },

    async createInvite() {
      const code = (await rpc('create_invite')) as string;
      return { code, expiresAt: new Date(Date.now() + 3_600_000).toISOString() };
    },

    async acceptInvite(code) {
      // The function reports failures as a status, not as an error.
      const status = (await rpc('accept_invite', { invite_code: code })) as string;
      if (status !== 'ok') throw toBackendError({ message: status });
    },

    async leaveCouple() {
      await rpc('leave_couple');
      coupleId = null;
    },

    async setTogetherSince(date) {
      await rpc('set_together_since', { since: date });
    },

    async listPosts() {
      const { data, error } = await client
        .from('posts')
        .select('id, author_id, kind, body, created_at')
        .order('created_at', { ascending: false })
        .limit(100);
      if (error) throw toBackendError(error);
      return (data as PostRow[]).map(toPost);
    },

    async send(kind, body) {
      if (!userId || !coupleId) throw new BackendError('unknown', 'not paired');
      const { data, error } = await client
        .from('posts')
        .insert({ couple_id: coupleId, author_id: userId, kind, body: kind === 'note' ? (body ?? '').trim() : null })
        .select('id, author_id, kind, body, created_at')
        .single();
      if (error) throw toBackendError(error);
      // Tell the partner's phone, so its widget updates while their app is
      // closed. Best effort: the post is saved either way, and the partner
      // still sees it when they open the app.
      void client.functions.invoke('notify', { body: { postId: (data as PostRow).id } }).catch(() => {});
      return toPost(data as PostRow);
    },

    async registerDevice(token, platform) {
      await rpc('register_device', { device_token: token, device_platform: platform });
    },

    onChange(listener) {
      // Row level security applies to realtime too: each person only receives
      // changes of their own couple.
      const channel = client
        .channel('couple-changes')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'posts' }, listener)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'couples' }, listener)
        .subscribe();
      return () => {
        void client.removeChannel(channel);
      };
    },
  };
}

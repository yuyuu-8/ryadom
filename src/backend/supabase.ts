import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import { recoveryCredentials } from '../lib/recovery-code.ts';
import { fetchWithTimeout } from '../lib/fetch-timeout.ts';

import { readFileBytes } from './read-file';
import { BackendError, type Backend, type BackendErrorCode, type Persona, type Post, type Snapshot } from './types';

const KNOWN_ERRORS: BackendErrorCode[] = [
  'invite_not_found',
  'own_invite',
  'already_paired',
  'too_many_attempts',
  'date_in_future',
  'already_answered',
  'bad_time',
  'too_many_scheduled',
];

const BUCKET = 'media';
/** Matches the bucket's limit on the server. */
const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
const LINK_SECONDS = 3600;
/** A link is reused until shortly before it expires, so images do not reload on every refresh. */
const LINK_REUSE_MS = 45 * 60_000;

/** Turns a Supabase/PostgREST error into one of our error codes. */
export function toBackendError(error: { message?: string } | null | undefined): BackendError {
  const message = error?.message ?? '';
  const known = KNOWN_ERRORS.find((code) => message.includes(code));
  if (known) return new BackendError(known, message);
  if (/network|fetch|timeout|abort/i.test(message)) return new BackendError('network', message);
  return new BackendError('unknown', message);
}

type PostRow = {
  id: string;
  author_id: string;
  kind: Post['kind'];
  body: string | null;
  image_path: string | null;
  duration_ms: number | null;
  created_at: string;
  reactions?: { user_id: string; emoji: string }[];
};
const POST_COLUMNS = 'id, author_id, kind, body, image_path, duration_ms, created_at, reactions(user_id, emoji)';

type ProfileRow = {
  display_name: string;
  animal: string | null;
  mood: string | null;
  status: string | null;
  mood_at: string | null;
};
const PROFILE_COLUMNS = 'display_name, animal, mood, status, mood_at';

const toPersona = (row: ProfileRow | null | undefined): Persona => ({
  animal: row?.animal ?? null,
  mood: row?.mood_at ? { mood: row.mood, status: row.status, at: row.mood_at } : null,
});

const toPost = (row: PostRow, imageUrl: string | null, me: string | null): Post => ({
  reactions: {
    mine: row.reactions?.find((reaction) => reaction.user_id === me)?.emoji ?? null,
    theirs: row.reactions?.find((reaction) => reaction.user_id !== me)?.emoji ?? null,
  },
  id: row.id,
  authorId: row.author_id,
  kind: row.kind,
  body: row.body,
  imageUrl,
  durationMs: row.duration_ms ?? null,
  createdAt: row.created_at,
});

export function createSupabaseBackend(url: string, anonKey: string): Backend {
  const fetchLimited = fetchWithTimeout((input, init) => fetch(input, init));
  const client: SupabaseClient = createClient(url, anonKey, {
    auth: { storage: AsyncStorage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false },
    // Without a limit a dead connection leaves Send and Delete spinning forever.
    global: { fetch: fetchLimited },
  });

  let userId: string | null = null;
  let anonymous = true;
  let coupleId: string | null = null;

  async function signIn(): Promise<string> {
    const { data: existing } = await client.auth.getSession();
    if (existing.session) {
      anonymous = existing.session.user.is_anonymous !== false;
      return existing.session.user.id;
    }
    anonymous = true;
    // First launch: an anonymous account, no e-mail or phone needed.
    const { data, error } = await client.auth.signInAnonymously();
    if (error || !data.user) throw toBackendError(error);
    return data.user.id;
  }

  const links = new Map<string, { url: string; madeAt: number }>();

  /** Short-lived links for private image files; a missing link is simply absent. */
  async function imageLinks(paths: string[]): Promise<Map<string, string>> {
    const now = Date.now();
    const missing = paths.filter((path) => now - (links.get(path)?.madeAt ?? 0) > LINK_REUSE_MS);
    if (missing.length > 0) {
      const { data } = await client.storage.from(BUCKET).createSignedUrls(missing, LINK_SECONDS);
      for (const item of data ?? []) {
        if (item.path && item.signedUrl && !item.error) links.set(item.path, { url: item.signedUrl, madeAt: now });
      }
    }
    const result = new Map<string, string>();
    for (const path of paths) {
      const link = links.get(path);
      if (link && now - link.madeAt <= LINK_SECONDS * 1000) result.set(path, link.url);
    }
    return result;
  }

  async function withImages(rows: PostRow[]): Promise<Post[]> {
    const paths = rows.flatMap((row) => (row.image_path ? [row.image_path] : []));
    const urls = paths.length > 0 ? await imageLinks(paths) : new Map<string, string>();
    return rows.map((row) => toPost(row, row.image_path ? (urls.get(row.image_path) ?? null) : null, userId));
  }

  // Tells the partner's phone, so its widget updates while their app is
  // closed. Best effort: the post is saved either way, and the partner still
  // sees it when they open the app.
  function notifyPartner(body: { postId: string } | { removedPostId: string } | { mood: true }) {
    void client.functions.invoke('notify', { body }).catch(() => {});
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

      const [profile, couple, invite, telegram] = await Promise.all([
        client.from('profiles').select(PROFILE_COLUMNS).eq('id', id).maybeSingle(),
        client.from('couples').select('id, user_a, user_b, together_since, color').is('ended_at', null).maybeSingle(),
        client.from('invites').select('code, expires_at').gt('expires_at', new Date().toISOString()).maybeSingle(),
        client.rpc('my_telegram_linked'),
      ]);
      const failed = profile.error ?? couple.error ?? invite.error;
      if (failed) throw toBackendError(failed);

      coupleId = couple.data?.id ?? null;
      let partnerRow: ProfileRow | null = null;
      if (couple.data) {
        const partnerId = couple.data.user_a === id ? couple.data.user_b : couple.data.user_a;
        const partner = await client.from('profiles').select(PROFILE_COLUMNS).eq('id', partnerId).maybeSingle();
        if (partner.error) throw toBackendError(partner.error);
        partnerRow = partner.data as ProfileRow | null;
      }
      const mine = profile.data as ProfileRow | null;

      return {
        me: { id, name: mine?.display_name ?? null, hasRecoveryCode: !anonymous, telegramLinked: telegram.data === true, ...toPersona(mine) },
        couple: couple.data
          ? {
              id: couple.data.id,
              partnerName: partnerRow?.display_name ?? '',
              partner: toPersona(partnerRow),
              togetherSince: couple.data.together_since,
              color: couple.data.color,
            }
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

    async deleteAccount() {
      // Through the server, not the database alone: it also removes the image
      // files at once and takes my words off the partner's widget.
      const { error } = await client.functions.invoke('delete-account', { method: 'POST' });
      if (error) {
        // The answer may have been lost on the way after the account was
        // already erased; then there is nothing left to retry.
        const { error: mine } = await client.auth.getUser().catch(() => ({ error: null }));
        if (mine?.code !== 'user_not_found') {
          throw new BackendError(error.name === 'FunctionsFetchError' ? 'network' : 'unknown', error.message);
        }
      }
      // The session belongs to nobody now; the next load starts a new one.
      await client.auth.signOut({ scope: 'local' }).catch(() => {});
      userId = null;
      coupleId = null;
      links.clear();
    },

    async createRecoveryCode() {
      const { data, error } = await client.functions.invoke('account-key', { method: 'POST' });
      const code = (data as { code?: string } | null)?.code;
      if (error || !code) {
        throw new BackendError(error?.name === 'FunctionsFetchError' ? 'network' : 'unknown', error?.message);
      }
      // The session now belongs to an account with a sign-in of its own;
      // refreshing makes the stored copy say so.
      await client.auth.refreshSession().catch(() => {});
      anonymous = false;
      return code;
    },

    async restoreAccount(code) {
      const credentials = recoveryCredentials(code);
      if (!credentials) throw new BackendError('invalid_code');
      if (coupleId) throw new BackendError('already_paired');

      // Checked with a throwaway client first: this phone's own account is
      // given up only once the code has proved right.
      const probe = createClient(url, anonKey, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
        global: { fetch: fetchLimited },
      });
      const { data, error } = await probe.auth.signInWithPassword(credentials);
      if (error || !data.session) {
        if (error?.code === 'invalid_credentials') throw new BackendError('invalid_code');
        if (error?.status === 429) throw new BackendError('too_many_attempts');
        throw toBackendError(error);
      }

      // The empty account this phone started with is of no use to anyone.
      await client.rpc('delete_account').then(
        () => {},
        () => {},
      );
      const entered = await client.auth.setSession({
        access_token: data.session.access_token,
        refresh_token: data.session.refresh_token,
      });
      if (entered.error) throw toBackendError(entered.error);
      userId = data.session.user.id;
      anonymous = false;
      links.clear();
    },

    async createTelegramLink() {
      return (await rpc('create_telegram_link')) as string;
    },

    async unlinkTelegram() {
      await rpc('unlink_my_telegram');
    },

    async setTogetherSince(date) {
      await rpc('set_together_since', { since: date });
    },

    async setCoupleColor(color) {
      await rpc('set_couple_color', { new_color: color });
      // So the partner's widgets change colour while their app is closed.
      notifyPartner({ mood: true });
    },

    async setAnimal(animal) {
      await rpc('set_my_animal', { new_animal: animal });
      // So the partner's mood widget follows while their app is closed.
      notifyPartner({ mood: true });
    },

    async setMood(mood, status) {
      await rpc('set_my_mood', { new_mood: mood, new_status: status });
      notifyPartner({ mood: true });
    },

    async questionToday() {
      const rows = (await rpc('question_today')) as
        | { day: string; question: number | null; mine: string | null; theirs: string | null; partner_answered: boolean }[]
        | null;
      const row = rows?.[0];
      return row
        ? { day: row.day, question: row.question, mine: row.mine, theirs: row.theirs, partnerAnswered: row.partner_answered }
        : null;
    },

    async answerQuestion(question, answer) {
      await rpc('answer_question', { question_no: question, answer });
    },

    async questionHistory() {
      return ((await rpc('question_history', { max_days: 100 })) ?? []) as { day: string; question: number; mine: string; theirs: string | null }[];
    },

    async listPosts() {
      const { data, error } = await client
        .from('posts')
        .select(POST_COLUMNS)
        .order('created_at', { ascending: false })
        .limit(100);
      if (error) throw toBackendError(error);
      return withImages(data as PostRow[]);
    },

    async listPostsBetween(from, to) {
      const { data, error } = await client
        .from('posts')
        .select(POST_COLUMNS)
        .gte('created_at', from)
        .lt('created_at', to)
        .order('created_at', { ascending: true })
        .limit(200);
      if (error) throw toBackendError(error);
      return withImages(data as PostRow[]);
    },

    async listPostTimes(from, to) {
      const { data, error } = await client
        .from('posts')
        .select('created_at')
        .gte('created_at', from)
        .lt('created_at', to)
        .limit(5000);
      if (error) throw toBackendError(error);
      return (data as { created_at: string }[]).map((row) => row.created_at);
    },

    async send(kind, body) {
      if (!userId || !coupleId) throw new BackendError('unknown', 'not paired');
      const { data, error } = await client
        .from('posts')
        .insert({ couple_id: coupleId, author_id: userId, kind, body: kind === 'note' ? (body ?? '').trim() : null })
        .select(POST_COLUMNS)
        .single();
      if (error) throw toBackendError(error);
      notifyPartner({ postId: (data as PostRow).id });
      return toPost(data as PostRow, null, userId);
    },

    async scheduleNote(body, deliverAt) {
      await rpc('schedule_note', { note: body, at: deliverAt });
    },

    async listScheduled() {
      const { data, error } = await client
        .from('scheduled_posts')
        .select('id, body, deliver_at')
        .order('deliver_at', { ascending: true });
      if (error) throw toBackendError(error);
      return (data as { id: string; body: string; deliver_at: string }[]).map((row) => ({
        id: row.id,
        body: row.body,
        deliverAt: row.deliver_at,
      }));
    },

    async cancelScheduled(id) {
      const { error } = await client.from('scheduled_posts').delete().eq('id', id);
      if (error) throw toBackendError(error);
    },

    async sendImage(kind, uri) {
      if (!userId || !coupleId) throw new BackendError('unknown', 'not paired');
      const bytes = await readFileBytes(uri);
      if (bytes.byteLength > MAX_IMAGE_BYTES) throw new BackendError('image_too_large');

      // The file goes first: a post must never point at a file that is not there.
      const name = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}.jpg`;
      const path = `${coupleId}/${name}`;
      const uploaded = await client.storage.from(BUCKET).upload(path, bytes, { contentType: 'image/jpeg' });
      if (uploaded.error) throw toBackendError(uploaded.error);

      const { data, error } = await client
        .from('posts')
        .insert({ couple_id: coupleId, author_id: userId, kind, body: null, image_path: path })
        .select(POST_COLUMNS)
        .single();
      if (error) throw toBackendError(error);
      notifyPartner({ postId: (data as PostRow).id });
      return (await withImages([data as PostRow]))[0];
    },

    async sendVoice(uri, durationMs) {
      if (!userId || !coupleId) throw new BackendError('unknown', 'not paired');
      const bytes = await readFileBytes(uri);
      if (bytes.byteLength > MAX_IMAGE_BYTES) throw new BackendError('image_too_large');

      const name = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}.m4a`;
      const path = `${coupleId}/${name}`;
      const uploaded = await client.storage.from(BUCKET).upload(path, bytes, { contentType: 'audio/mp4' });
      if (uploaded.error) throw toBackendError(uploaded.error);

      const { data, error } = await client
        .from('posts')
        .insert({
          couple_id: coupleId,
          author_id: userId,
          kind: 'voice',
          body: null,
          image_path: path,
          duration_ms: Math.max(1, Math.min(61_000, Math.round(durationMs))),
        })
        .select(POST_COLUMNS)
        .single();
      if (error) throw toBackendError(error);
      notifyPartner({ postId: (data as PostRow).id });
      return (await withImages([data as PostRow]))[0];
    },

    async deletePost(id) {
      // The database only lets a person delete their own posts; deleting
      // someone else's removes nothing and is reported as a failure.
      const { data, error } = await client.from('posts').delete().eq('id', id).select('id, image_path');
      if (error) throw toBackendError(error);
      const removed = (data ?? []) as { id: string; image_path: string | null }[];
      if (removed.length === 0) throw new BackendError('unknown', 'post not deleted');

      const paths = removed.flatMap((row) => (row.image_path ? [row.image_path] : []));
      if (paths.length > 0) {
        // Best effort: a file that stays is removed by the server's clean-up.
        await client.storage.from(BUCKET).remove(paths).catch(() => {});
        for (const path of paths) links.delete(path);
      }
      // So the partner's widget stops showing it while their app is closed.
      notifyPartner({ removedPostId: id });
    },

    async react(postId, emoji) {
      await rpc('react', { target_post: postId, new_emoji: emoji });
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
        .on('postgres_changes', { event: '*', schema: 'public', table: 'reactions' }, listener)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'question_answers' }, listener)
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'profiles' }, listener)
        .subscribe();
      return () => {
        void client.removeChannel(channel);
      };
    },
  };
}

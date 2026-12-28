// In-memory backend for trying the app without a server. It plays the partner:
// "Саша" joins a few seconds after an invite is created and answers notes.

import { normalizeInviteCode, INVITE_CODE_LENGTH } from '../lib/invite-code.ts';
import { BackendError, type Backend, type Couple, type Invite, type Persona, type Post, type QuestionToday, type ScheduledNote, type Snapshot } from './types.ts';

const ME = 'demo-me';
const PARTNER = 'demo-partner';
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export type DemoOptions = {
  /** Delay before the simulated partner acts, in ms. */
  partnerDelayMs?: number;
  now?: () => Date;
  random?: () => number;
};

export function createDemoBackend(options: DemoOptions = {}): Backend {
  const delay = options.partnerDelayMs ?? 3500;
  const now = options.now ?? (() => new Date());
  const random = options.random ?? Math.random;

  let name: string | null = null;
  let persona: Persona = { animal: null, mood: null };
  let couple: Couple | null = null;
  let invite: Invite | null = null;
  let posts: Post[] = [];
  let nextId = 1;
  let hasCode = false;
  let scheduled: ScheduledNote[] = [];
  let answered: QuestionToday | null = null;
  const listeners = new Set<() => void>();
  const timers = new Set<ReturnType<typeof setTimeout>>();

  const notify = () => listeners.forEach((listener) => listener());

  function later(action: () => void) {
    const timer = setTimeout(() => {
      timers.delete(timer);
      action();
      notify();
    }, delay);
    timers.add(timer);
  }

  function addPost(
    authorId: string,
    kind: Post['kind'],
    body: string | null,
    imageUrl: string | null = null,
    durationMs: number | null = null,
  ): Post {
    const post: Post = {
      id: `demo-${nextId++}`,
      authorId,
      kind,
      body,
      imageUrl,
      durationMs,
      createdAt: now().toISOString(),
      reactions: { mine: null, theirs: null },
    };
    posts = [post, ...posts];
    return post;
  }

  function pair() {
    couple = {
      id: 'demo-couple',
      partnerName: 'Саша',
      partner: { animal: 'bear', mood: { mood: 'miss', status: null, at: now().toISOString() } },
      togetherSince: null,
      color: null,
    };
    invite = null;
    later(() => addPost(PARTNER, 'note', 'Привет! Теперь мы рядом 💌'));
  }

  return {
    isDemo: true,

    async load(): Promise<Snapshot> {
      return { me: { id: ME, name, hasRecoveryCode: hasCode, telegramLinked: false, ...persona }, couple, invite };
    },

    async saveName(value) {
      name = value.trim();
    },

    async createInvite() {
      if (couple) throw new BackendError('already_paired');
      let code = '';
      for (let i = 0; i < INVITE_CODE_LENGTH; i++) code += ALPHABET[Math.floor(random() * ALPHABET.length)];
      const created: Invite = { code, expiresAt: new Date(now().getTime() + 3_600_000).toISOString() };
      invite = created;
      // The simulated partner types the code in on their phone.
      later(() => {
        if (invite === created && !couple) pair();
      });
      return created;
    },

    async acceptInvite(code) {
      if (couple) throw new BackendError('already_paired');
      const clean = normalizeInviteCode(code);
      if (clean.length !== INVITE_CODE_LENGTH) throw new BackendError('invite_not_found');
      if (invite && clean === invite.code) throw new BackendError('own_invite');
      pair();
    },

    async leaveCouple() {
      for (const timer of timers) clearTimeout(timer);
      timers.clear();
      couple = null;
      posts = [];
    },

    async deleteAccount() {
      for (const timer of timers) clearTimeout(timer);
      timers.clear();
      name = null;
      persona = { animal: null, mood: null };
      couple = null;
      invite = null;
      posts = [];
    },

    async createRecoveryCode() {
      hasCode = true;
      return 'DEMQDEMQDEMQDEMQDEMQ';
    },

    // There is no other phone to come from in the demo.
    async restoreAccount() {
      throw new BackendError('invalid_code');
    },

    async createTelegramLink() {
      throw new BackendError('unknown', 'no bot in the demo');
    },

    async unlinkTelegram() {},

    async setTogetherSince(date) {
      if (!couple) return;
      if (date > now().toISOString().slice(0, 10)) throw new BackendError('date_in_future');
      couple = { ...couple, togetherSince: date };
    },

    async setCoupleColor(color) {
      if (couple) couple = { ...couple, color };
    },

    async setAnimal(animal) {
      persona = { ...persona, animal };
    },

    async setMood(mood, status) {
      const text = (status ?? '').trim() || null;
      persona = { ...persona, mood: mood || text ? { mood, status: text, at: now().toISOString() } : null };
    },

    async questionToday() {
      const day = now().toISOString().slice(0, 10);
      if (!couple) return null;
      return answered?.day === day ? answered : { day, question: null, mine: null, theirs: null, partnerAnswered: false };
    },

    async answerQuestion(question, answer) {
      const day = now().toISOString().slice(0, 10);
      if (answered?.day === day) throw new BackendError('already_answered');
      const mine: QuestionToday = { day, question, mine: answer.trim(), theirs: null, partnerAnswered: false };
      answered = mine;
      later(() => {
        if (answered === mine) answered = { ...mine, theirs: 'А я отвечу так же 💛', partnerAnswered: true };
      });
    },

    async questionHistory() {
      return answered?.mine && answered.question !== null
        ? [{ day: answered.day, question: answered.question, mine: answered.mine, theirs: answered.theirs }]
        : [];
    },

    async listPosts() {
      return posts;
    },

    async listPostsBetween(from, to) {
      return posts.filter((post) => post.createdAt >= from && post.createdAt < to).reverse();
    },

    async listPostTimes(from, to) {
      return posts.filter((post) => post.createdAt >= from && post.createdAt < to).map((post) => post.createdAt);
    },

    async send(kind, body) {
      if (!couple) throw new BackendError('unknown', 'not paired');
      const post = addPost(ME, kind, kind === 'note' ? (body ?? '').trim() : null);
      later(() => {
        if (couple) addPost(PARTNER, kind === 'note' ? 'hug' : kind, null);
      });
      return post;
    },

    async scheduleNote(body, deliverAt) {
      if (new Date(deliverAt).getTime() < now().getTime() + 60_000) throw new BackendError('bad_time');
      scheduled = [...scheduled, { id: `demo-later-${nextId++}`, body: body.trim(), deliverAt }].sort((x, y) =>
        x.deliverAt.localeCompare(y.deliverAt),
      );
    },

    // The demo keeps them waiting: there is no clock running behind it.
    async listScheduled() {
      return scheduled;
    },

    async cancelScheduled(id) {
      scheduled = scheduled.filter((note) => note.id !== id);
    },

    async sendImage(kind, uri) {
      if (!couple) throw new BackendError('unknown', 'not paired');
      const post = addPost(ME, kind, null, uri);
      // The simulated partner sends the same picture back, so the widget has something to show.
      later(() => {
        if (couple) addPost(PARTNER, kind, null, uri);
      });
      return post;
    },

    async sendVoice(uri, durationMs) {
      if (!couple) throw new BackendError('unknown', 'not paired');
      return addPost(ME, 'voice', null, uri, durationMs);
    },

    async deletePost(id) {
      posts = posts.filter((post) => post.id !== id || post.authorId !== ME);
    },

    async react(postId, emoji) {
      posts = posts.map((post) => (post.id === postId ? { ...post, reactions: { ...post.reactions, mine: emoji } } : post));
      // The simulated partner likes whatever I react to.
      if (emoji) {
        later(() => {
          posts = posts.map((post) => (post.id === postId ? { ...post, reactions: { ...post.reactions, theirs: '❤️' } } : post));
        });
      }
    },

    // The demo has no server to deliver anything.
    async registerDevice() {},

    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

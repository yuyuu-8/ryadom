// The app talks to its backend only through this interface. There are two
// implementations: Supabase (real) and an in-memory demo used when no backend
// is configured, so the app can be opened and clicked through without setup.

export type PostKind = 'note' | 'hug' | 'kiss' | 'photo' | 'drawing' | 'voice';

export type Post = {
  id: string;
  authorId: string;
  kind: PostKind;
  body: string | null;
  /**
   * Where to load the image of a photo or drawing from. A short-lived link:
   * use the post id, not this address, as the cache key.
   */
  imageUrl: string | null;
  /** Length of a voice note; its file is at `imageUrl`. Null for everything else. */
  durationMs: number | null;
  /** ISO timestamp. */
  createdAt: string;
  /** One emoji per person, or null. */
  reactions: { mine: string | null; theirs: string | null };
};

/** The emoji a post can be answered with. */
export const REACTIONS = ['❤️', '😂', '😮', '😢', '🔥', '👍'] as const;

export type Invite = { code: string; expiresAt: string };

/** What a person chose to show about themself. */
export type Persona = {
  /** A key of the app's animal list, or null. */
  animal: string | null;
  /** Null when neither a mood nor a status was ever set. */
  mood: { mood: string | null; status: string | null; at: string } | null;
};

export type Couple = {
  id: string;
  partnerName: string;
  partner: Persona;
  /** A key of the app's palette; null until the couple picks one. */
  color: string | null;
  /** "YYYY-MM-DD" or null when the couple has not set it yet. */
  togetherSince: string | null;
};

export type Snapshot = {
  me: {
    id: string;
    name: string | null;
    /** True once the account has a recovery code, so it can be entered from another phone. */
    hasRecoveryCode: boolean;
    telegramLinked: boolean;
  } & Persona;
  couple: Couple | null;
  invite: Invite | null;
};

export type BackendErrorCode =
  | 'invite_not_found'
  | 'own_invite'
  | 'already_paired'
  | 'too_many_attempts'
  | 'date_in_future'
  | 'already_answered'
  | 'invalid_code'
  | 'bad_time'
  | 'too_many_scheduled'
  | 'image_too_large'
  | 'network'
  | 'unknown';

/** Today's question of the day, as the caller may see it. */
export type QuestionToday = {
  /** The server's day, "YYYY-MM-DD". */
  day: string;
  /** Fixed by the first answer of the day; null while nobody has answered. */
  question: number | null;
  mine: string | null;
  /** Null until I have answered myself. */
  theirs: string | null;
  partnerAnswered: boolean;
};

export type QuestionPast = { day: string; question: number; mine: string; theirs: string | null };

/** A note waiting for its time. */
export type ScheduledNote = { id: string; body: string; deliverAt: string };

export class BackendError extends Error {
  readonly code: BackendErrorCode;

  constructor(code: BackendErrorCode, message?: string) {
    super(message ?? code);
    this.code = code;
  }
}

export interface Backend {
  readonly isDemo: boolean;
  /** Signs in (anonymously on first launch) and loads who I am and my couple. */
  load(): Promise<Snapshot>;
  saveName(name: string): Promise<void>;
  createInvite(): Promise<Invite>;
  acceptInvite(code: string): Promise<void>;
  leaveCouple(): Promise<void>;
  /**
   * Erases my account for good: name, couple, and the whole shared history
   * with its images, the partner's posts included. The app then starts over
   * as on a first launch.
   */
  deleteAccount(): Promise<void>;
  /**
   * Makes a new recovery code for my account and returns it (20 characters).
   * The previous code stops working, and other phones signed into this
   * account are signed out.
   */
  createRecoveryCode(): Promise<string>;
  /**
   * Enters the account a recovery code belongs to. Only for a phone that is
   * not in a couple: its own empty account is dropped.
   */
  restoreAccount(code: string): Promise<void>;
  /** A one-time code for the bot link `t.me/<bot>?start=link_<code>`; valid for ten minutes. */
  createTelegramLink(): Promise<string>;
  unlinkTelegram(): Promise<void>;
  setTogetherSince(date: string): Promise<void>;
  /** The couple's shared colour, a key of the palette. */
  setCoupleColor(color: string): Promise<void>;
  setAnimal(animal: string | null): Promise<void>;
  /** Both null clears the mood. */
  setMood(mood: string | null, status: string | null): Promise<void>;
  questionToday(): Promise<QuestionToday | null>;
  /** One answer a day; it cannot be changed afterwards. */
  answerQuestion(question: number, answer: string): Promise<void>;
  /** Days I answered, newest first. */
  questionHistory(): Promise<QuestionPast[]>;
  /** Newest first. */
  listPosts(): Promise<Post[]>;
  /** Posts of a stretch of time (ISO moments, `to` exclusive), oldest first. For memories. */
  listPostsBetween(from: string, to: string): Promise<Post[]>;
  /** When each post of a stretch of time was sent; for marking days in the calendar. */
  listPostTimes(from: string, to: string): Promise<string[]>;
  send(kind: 'note' | 'hug' | 'kiss', body?: string): Promise<Post>;
  /** Queues a note to be delivered at an ISO moment, at least a minute ahead. */
  scheduleNote(body: string, deliverAt: string): Promise<void>;
  /** My waiting notes, the soonest first. */
  listScheduled(): Promise<ScheduledNote[]>;
  cancelScheduled(id: string): Promise<void>;
  /** Sends a JPEG file from this device (a `file://`, `blob:` or `data:` address). */
  sendImage(kind: 'photo' | 'drawing', uri: string): Promise<Post>;
  /** Sends a recording made on this device (an m4a file), up to a minute long. */
  sendVoice(uri: string, durationMs: number): Promise<Post>;
  /** Deletes one of my own posts, with its image. The partner's posts cannot be deleted. */
  deletePost(id: string): Promise<void>;
  /** Sets or changes my reaction to a post; null takes it back. */
  react(postId: string, emoji: string | null): Promise<void>;
  /**
   * Remembers this phone's push address, so the partner's posts can reach its
   * home screen widget while the app is closed.
   */
  registerDevice(token: string, platform: 'android' | 'ios'): Promise<void>;
  /** Calls the listener when the couple or its posts may have changed. */
  onChange(listener: () => void): () => void;
}

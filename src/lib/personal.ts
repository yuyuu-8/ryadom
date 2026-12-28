// The lists a person picks from: an animal and a mood. The server stores the
// key; the picture lives here, so both phones always draw the same thing.

export const ANIMALS = {
  cat: '🐱', dog: '🐶', fox: '🦊', bear: '🐻', bunny: '🐰', panda: '🐼', koala: '🐨', tiger: '🐯',
  lion: '🦁', wolf: '🐺', hedgehog: '🦔', owl: '🦉', penguin: '🐧', frog: '🐸', otter: '🦦', raccoon: '🦝',
  mouse: '🐭', hamster: '🐹', deer: '🦌', unicorn: '🦄', dragon: '🐲', whale: '🐳', bee: '🐝', sloth: '🦥',
} as const;
export type Animal = keyof typeof ANIMALS;

export const MOODS = {
  happy: '😊', inlove: '🥰', miss: '🥺', sleepy: '😴', busy: '💼', sad: '😔',
  sick: '🤒', angry: '😤', calm: '😌', party: '🥳', hungry: '🍕', study: '📚',
} as const;
export type Mood = keyof typeof MOODS;

export const STATUS_MAX = 60;
/** A mood is news, not a label: after a day it is no longer shown. */
export const MOOD_LIFETIME_MS = 24 * 3_600_000;

/** The picture of an animal, or an empty string for none or one this version does not know. */
export const animalEmoji = (key: string | null | undefined): string =>
  key && key in ANIMALS ? ANIMALS[key as Animal] : '';

export const moodEmoji = (key: string | null | undefined): string =>
  key && key in MOODS ? MOODS[key as Mood] : '';

export type MoodState = { mood: string | null; status: string | null; at: string };

/** The mood as it should be shown now: null once it is a day old. */
export function freshMood(state: MoodState | null | undefined, now: Date = new Date()): MoodState | null {
  if (!state) return null;
  const age = now.getTime() - new Date(state.at).getTime();
  if (!(age < MOOD_LIFETIME_MS)) return null;
  return state.mood || state.status ? state : null;
}

/** "🦊 Аня": the name with the animal in front, when there is one. */
export const withAnimal = (name: string, animal: string | null | undefined): string => {
  const emoji = animalEmoji(animal);
  return emoji ? `${emoji} ${name}` : name;
};

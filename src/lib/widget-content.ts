// Decides what the home screen widget shows. Pure, so it can be tested and
// later reused for the iOS widget.

export type WidgetImage = { postId: string; kind: 'photo' | 'drawing' };

export type WidgetContent = {
  title: string;
  /** For a photo or drawing this is the text shown if the image cannot be loaded. */
  body: string;
  footer: string;
  image: WidgetImage | null;
  /** The post on show, or null for the waiting line. Lets the phone take it down if it is deleted. */
  postId: string | null;
};

export type WidgetInput = {
  myId: string;
  partnerName: string;
  /** Newest first, as the feed has them. */
  posts: readonly { id: string; authorId: string; kind: string; body: string | null }[];
  daysLabel: string | null;
  texts: { hug: string; kiss: string; photo: string; drawing: string; voice: string; waiting: string };
};

/**
 * The widget shows the newest thing the PARTNER sent: the widget is where
 * their words land, not an echo of my own. Null means "not in a couple":
 * the widget then falls back to its neutral built-in text.
 */
export function widgetContent(input: WidgetInput | null): WidgetContent | null {
  if (!input) return null;
  const latest = input.posts.find((post) => post.authorId !== input.myId);
  const { texts } = input;
  const body = !latest
    ? texts.waiting
    : latest.kind === 'hug'
      ? texts.hug
      : latest.kind === 'kiss'
        ? texts.kiss
        : latest.kind === 'photo'
          ? texts.photo
          : latest.kind === 'drawing'
            ? texts.drawing
            : latest.kind === 'voice'
              ? texts.voice
            : (latest.body ?? '').trim();
  const image: WidgetImage | null =
    latest?.kind === 'photo' || latest?.kind === 'drawing' ? { postId: latest.id, kind: latest.kind } : null;
  return { title: input.partnerName, body, footer: input.daysLabel ?? '', image, postId: latest?.id ?? null };
}

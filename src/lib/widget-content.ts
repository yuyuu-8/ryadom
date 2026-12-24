// Decides what the home screen widget shows. Pure, so it can be tested and
// later reused for the iOS widget.

export type WidgetContent = { title: string; body: string; footer: string };

export type WidgetInput = {
  myId: string;
  partnerName: string;
  /** Newest first, as the feed has them. */
  posts: readonly { authorId: string; kind: string; body: string | null }[];
  daysLabel: string | null;
  texts: { hug: string; kiss: string; waiting: string };
};

/**
 * The widget shows the newest thing the PARTNER sent: the widget is where
 * their words land, not an echo of my own. Null means "not in a couple":
 * the widget then falls back to its neutral built-in text.
 */
export function widgetContent(input: WidgetInput | null): WidgetContent | null {
  if (!input) return null;
  const latest = input.posts.find(
    (post) => post.authorId !== input.myId && (post.kind === 'note' || post.kind === 'hug' || post.kind === 'kiss'),
  );
  const body = !latest
    ? input.texts.waiting
    : latest.kind === 'hug'
      ? input.texts.hug
      : latest.kind === 'kiss'
        ? input.texts.kiss
        : (latest.body ?? '').trim();
  return { title: input.partnerName, body, footer: input.daysLabel ?? '' };
}

import type { Backend, Post, Snapshot } from '@/backend';
import { messages } from '@/i18n/messages';
import { deviceLanguage } from '@/i18n';
import { daysTogether } from '@/lib/days-together';
import { widgetContent } from '@/lib/widget-content';
import Widget from '../../modules/widget';

/** Pushes the current state to the home screen widget (Android only for now). */
export function syncWidget(snapshot: Snapshot | null, posts: readonly Post[]): void {
  if (!Widget) return;
  const t = messages[deviceLanguage];
  const couple = snapshot?.couple ?? null;
  const days = couple?.togetherSince ? daysTogether(couple.togetherSince) : null;

  const content = widgetContent(
    snapshot && couple
      ? {
          myId: snapshot.me.id,
          partnerName: couple.partnerName,
          posts,
          daysLabel: days !== null ? t.daysTogether(days) : null,
          texts: { hug: t.sentHug, kiss: t.sentKiss, photo: t.sentPhoto, drawing: t.sentDrawing, waiting: t.widgetWaiting },
        }
      : null,
  );

  try {
    if (!content) return Widget.clear(); // not in a couple: neutral widget, nothing of the former partner
    // The widget downloads the image itself; without a link it shows the text.
    const imageUrl = content.image ? (posts.find((post) => post.id === content.image!.postId)?.imageUrl ?? null) : null;
    Widget.setContent(
      content.title,
      content.body,
      content.footer,
      imageUrl,
      imageUrl ? content.image!.postId : null,
      imageUrl ? content.image!.kind : null,
      content.postId,
    );
  } catch {
    // The widget is a convenience; never let it break the app.
  }
}

/**
 * Registers this phone for push messages. Without it the widget only changes
 * while the app is open. Quietly does nothing where push is unavailable.
 */
export async function registerForPush(backend: Backend): Promise<void> {
  if (!Widget || backend.isDemo) return;
  try {
    const token = await Widget.pushToken();
    if (token) await backend.registerDevice(token, 'android');
  } catch {
    // Try again the next time the app opens.
  }
}

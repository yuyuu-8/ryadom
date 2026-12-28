import { PermissionsAndroid, Platform } from 'react-native';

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
          texts: { hug: t.sentHug, kiss: t.sentKiss, photo: t.sentPhoto, drawing: t.sentDrawing, voice: t.sentVoice, waiting: t.widgetWaiting },
        }
      : null,
  );

  try {
    if (!content) return Widget.clear(); // not in a couple: neutral widget, nothing of the former partner
    const mood = couple?.partner.mood ?? null;
    Widget.setCouple(
      couple?.togetherSince ?? null,
      couple?.partner.animal ?? null,
      mood?.mood ?? null,
      mood?.status ?? null,
      mood ? new Date(mood.at).getTime() || 0 : 0,
      couple?.color ?? null,
    );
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
  void askToNotify();
  try {
    const token = await Widget.pushToken();
    if (token) await backend.registerDevice(token, 'android');
  } catch {
    // Try again the next time the app opens.
  }
}

/**
 * Android 13 and later show notifications only with the person's consent; the
 * system asks once and remembers the answer. Refused or not, the widget keeps
 * updating: only the sound and the notification depend on this.
 */
async function askToNotify(): Promise<void> {
  try {
    // Turned off in the app's settings: nothing to ask for.
    if (!Widget || !Widget.notificationsEnabled()) return;
    Widget.prepareNotifications();
    if (Platform.OS !== 'android' || Number(Platform.Version) < 33) return;
    const permission = PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS;
    if (await PermissionsAndroid.check(permission)) return;
    await PermissionsAndroid.request(permission);
  } catch {
    // Not worth interrupting anyone for.
  }
}

export type NotificationSetting = {
  /** The switch in the app's settings. */
  enabled: boolean;
  /** False when the phone's own settings block the app's notifications. */
  allowed: boolean;
};

/** Null where there are no notifications (web, iOS for now). */
export function notificationSetting(): NotificationSetting | null {
  try {
    if (!Widget) return null;
    return { enabled: Widget.notificationsEnabled(), allowed: Widget.notificationsAllowed() };
  } catch {
    return null;
  }
}

/** Turning on also asks the system for consent if it was never given. */
export async function setNotifications(enabled: boolean): Promise<NotificationSetting | null> {
  try {
    Widget?.setNotificationsEnabled(enabled);
    if (enabled) await askToNotify();
  } catch {
    // The switch shows what was actually stored.
  }
  return notificationSetting();
}

/** The app is on screen, so its notifications have nothing left to tell. */
export function clearNotifications(): void {
  try {
    Widget?.clearNotifications();
  } catch {
    // Same as the widget: a convenience only.
  }
}

/** Whether the full-screen photo may offer "Save". */
export function canSaveToGallery(): boolean {
  try {
    return Boolean(Widget?.canSaveToGallery());
  } catch {
    return false;
  }
}

/** Saves a photo or drawing to the phone's gallery; false when it did not work. */
export async function saveToGallery(url: string): Promise<boolean> {
  try {
    return Boolean(await Widget?.saveToGallery(url));
  } catch {
    return false;
  }
}

export type WidgetKind = 'note' | 'days' | 'status';

/** Asks the launcher to add a widget of the given kind; false when the launcher cannot. */
export function requestWidget(kind: WidgetKind): boolean {
  try {
    return Boolean(Widget?.requestPin(kind));
  } catch {
    return false;
  }
}

export const widgetsAvailable = (): boolean => Boolean(Widget);

import { NativeModule, requireOptionalNativeModule } from 'expo';

declare class RyadomWidgetModule extends NativeModule<{}> {
  /**
   * Null for a line means "show the built-in empty state". With an image link
   * the widget downloads the picture and shows it instead of the text;
   * `imageKey` names the picture (the post id) so it is downloaded once, and
   * `imageKind` is 'photo' (fills the widget) or 'drawing' (shown whole).
   * `postKey` is the id of the post on show, so it can be taken down when a
   * push message says it was deleted.
   */
  setContent(
    title: string | null,
    body: string | null,
    footer: string | null,
    imageUrl: string | null,
    imageKey: string | null,
    imageKind: string | null,
    postKey: string | null,
  ): void;
  clear(): void;
  /** How many copies of the widget are on the home screen. */
  placedCount(): number;
  /** Opens the launcher's "add widget" dialog; false when unsupported. */
  requestPin(): boolean;
  /** Creates the notification category in the system settings. */
  prepareNotifications(): void;
  /** The switch in the app's settings; kept on the phone. */
  setNotificationsEnabled(enabled: boolean): void;
  notificationsEnabled(): boolean;
  /** False when the phone's own settings block the app's notifications. */
  notificationsAllowed(): boolean;
  /** Removes the app's notifications from the shade. */
  clearNotifications(): void;
  /** This phone's address for push messages; null when push is unavailable. */
  pushToken(): Promise<string | null>;
}

// Null on platforms without the native module (iOS for now, Expo Go).
export default requireOptionalNativeModule<RyadomWidgetModule>('RyadomWidget');

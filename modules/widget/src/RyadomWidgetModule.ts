import { NativeModule, requireOptionalNativeModule } from 'expo';

declare class RyadomWidgetModule extends NativeModule<{}> {
  /** Null for a line means "show the built-in empty state". */
  setContent(title: string | null, body: string | null, footer: string | null): void;
  clear(): void;
  /** How many copies of the widget are on the home screen. */
  placedCount(): number;
  /** Opens the launcher's "add widget" dialog; false when unsupported. */
  requestPin(): boolean;
}

// Null on platforms without the native module (iOS for now, Expo Go).
export default requireOptionalNativeModule<RyadomWidgetModule>('RyadomWidget');

import { File } from 'expo-file-system';
import { Platform } from 'react-native';

/** Reads a local file (the result of the camera, the gallery or the drawing canvas). */
export async function readFileBytes(uri: string): Promise<ArrayBuffer> {
  // In a browser the address is a blob: or data: link, which fetch can read.
  if (Platform.OS === 'web') return (await fetch(uri)).arrayBuffer();
  return new File(uri).arrayBuffer();
}

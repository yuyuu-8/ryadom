import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

/** The longer side of a photo we send. Enough for a phone screen, small to upload. */
const MAX_SIDE = 1280;

export type PhotoSource = 'camera' | 'gallery';
export type PickResult = { status: 'picked'; uri: string } | { status: 'cancelled' } | { status: 'no_permission' };

/**
 * Lets the person take or choose a photo and returns it as a small JPEG file,
 * turned the right way up.
 */
export async function pickPhoto(source: PhotoSource): Promise<PickResult> {
  if (source === 'camera') {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) return { status: 'no_permission' };
  }
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1, exif: false };
  const picked =
    source === 'camera'
      ? await ImagePicker.launchCameraAsync(options)
      : await ImagePicker.launchImageLibraryAsync(options);
  if (picked.canceled || !picked.assets[0]) return { status: 'cancelled' };

  const { uri, width, height } = picked.assets[0];
  const resize =
    Math.max(width, height) <= MAX_SIDE ? [] : [{ resize: width >= height ? { width: MAX_SIDE } : { height: MAX_SIDE } }];
  // Re-saving also drops the location and camera details stored in the file.
  const small = await manipulateAsync(uri, resize, { compress: 0.8, format: SaveFormat.JPEG });
  return { status: 'picked', uri: small.uri };
}

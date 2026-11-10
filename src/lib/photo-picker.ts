import * as ImagePicker from 'expo-image-picker';

export type PickedPhoto = { base64: string; mimeType: string };

/** Compressed enough to upload quickly while keeping printed text readable. */
const PHOTO_QUALITY = 0.5;

/** Takes a new photo or picks one from the library. Null if Ishaan cancels. */
export async function pickPhoto(source: 'camera' | 'library'): Promise<PickedPhoto | null> {
  const options: ImagePicker.ImagePickerOptions = {
    mediaTypes: ['images'],
    quality: PHOTO_QUALITY,
    base64: true,
  };
  if (source === 'camera') {
    const { granted } = await ImagePicker.requestCameraPermissionsAsync();
    if (!granted) {
      throw new Error('Camera access is off. Turn it on for Expo Go in the iPhone Settings app.');
    }
  }
  const result =
    source === 'camera'
      ? await ImagePicker.launchCameraAsync(options)
      : await ImagePicker.launchImageLibraryAsync(options);
  if (result.canceled) {
    return null;
  }
  const asset = result.assets[0];
  if (asset.base64 === null || asset.base64 === undefined) {
    throw new Error("Couldn't read that photo. Try another one.");
  }
  return { base64: asset.base64, mimeType: asset.mimeType ?? 'image/jpeg' };
}

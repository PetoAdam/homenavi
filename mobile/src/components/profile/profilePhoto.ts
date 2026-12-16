import type { ImagePickerAsset } from 'expo-image-picker';
import { Platform } from 'react-native';

const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const allowedTypes = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp']);

export function profilePhotoForm(asset: ImagePickerAsset) {
  const sizes = [asset.fileSize, asset.file?.size].filter((size): size is number => typeof size === 'number');
  if (sizes.some((size) => !Number.isFinite(size) || size <= 0 || size > MAX_PHOTO_BYTES)) throw new Error('Choose an image no larger than 5 MB.');
  const suffix = (asset.fileName || asset.uri).split(/[?#]/)[0].split('.').pop()?.toLowerCase();
  const extensionTypes: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp' };
  const type = asset.file?.type || asset.mimeType || (suffix ? extensionTypes[suffix] : '');
  if (!type || !allowedTypes.has(type.toLowerCase())) throw new Error('Choose a JPEG, PNG, GIF or WebP image.');
  const extension = type.toLowerCase() === 'image/jpeg' ? 'jpg' : type.slice('image/'.length).toLowerCase();
  const form = new FormData();
  if (Platform.OS === 'web') {
    if (!asset.file) throw new Error('The selected photo could not be read.');
    const file = asset.file.type ? asset.file : new File([asset.file], `profile.${extension}`, { type: type.toLowerCase() });
    form.append('file', file, `profile.${extension}`);
  } else {
    if (!/^(file|content):\/\//i.test(asset.uri)) throw new Error('The selected photo could not be read.');
    // React Native accepts URI-backed parts, unlike the DOM FormData typings.
    const nativeForm = form as FormData & { append(key: string, value: { uri: string; name: string; type: string }): void };
    nativeForm.append('file', { uri: asset.uri, name: `profile.${extension}`, type: type.toLowerCase() });
  }
  return form;
}

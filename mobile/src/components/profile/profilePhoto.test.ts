import { expect, jest, test } from '@jest/globals';
import type { ImagePickerAsset } from 'expo-image-picker';
import { profilePhotoForm } from './profilePhoto';

const image: ImagePickerAsset = { uri: 'file:///cache/photo.jpg', width: 100, height: 100, mimeType: 'image/jpeg', fileSize: 1024 };

test('builds a native multipart image without exposing the original filename', () => {
  const append = jest.spyOn(FormData.prototype, 'append');
  try {
    profilePhotoForm(image);
    expect(append.mock.calls[0]).toEqual(['file', { uri: image.uri, name: 'profile.jpg', type: 'image/jpeg' }]);
  } finally { append.mockRestore(); }
});

test('rejects oversized, unsupported and non-local images', () => {
  expect(() => profilePhotoForm({ ...image, fileSize: 5 * 1024 * 1024 + 1 })).toThrow(/5 MB/);
  expect(() => profilePhotoForm({ ...image, mimeType: 'image/heic' })).toThrow(/JPEG/);
  expect(() => profilePhotoForm({ ...image, uri: 'https://other.example/photo.jpg' })).toThrow(/could not be read/);
});

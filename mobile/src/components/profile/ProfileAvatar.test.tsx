import { expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { ProfileAvatar, resolveProfilePictureUrl } from './ProfileAvatar';

test('resolves server pictures while rejecting unsafe URLs', () => {
  expect(resolveProfilePictureUrl('/api/profile-pictures/users/1?v=2', 'https://home.example')).toBe('https://home.example/api/profile-pictures/users/1?v=2');
  expect(resolveProfilePictureUrl('https://user:pass@example.test/photo', 'https://home.example')).toBe('');
  expect(resolveProfilePictureUrl('javascript:alert(1)', 'https://home.example')).toBe('');
});

test('retries the same picture after an explicit refresh', async () => {
  const onImageError = jest.fn();
  const avatar = (revision: number) => <ProfileAvatar uri="https://home.example/photo" firstName="Jamie" lastName="Example" label="Photo" retryKey={revision} onImageError={onImageError} />;
  const view = await render(avatar(0));
  await fireEvent(screen.getByLabelText('Photo'), 'error');
  expect(screen.getByText('JE')).toBeTruthy();
  expect(onImageError).toHaveBeenCalledWith('https://home.example/photo');
  await view.rerender(avatar(1));
  expect(screen.getByLabelText('Photo')).toBeTruthy();
});

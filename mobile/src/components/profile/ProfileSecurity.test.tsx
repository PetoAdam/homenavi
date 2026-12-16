import { beforeEach, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { ProfileSecurity } from './ProfileSecurity';

const mockEmailRequest = jest.fn<(_id: string) => Promise<any>>();
const mockEmailConfirm = jest.fn<(_id: string, _code: string) => Promise<any>>();
const mockSetup = jest.fn<() => Promise<any>>();
const mockVerify = jest.fn<(_code: string, _method: 'totp' | 'email') => Promise<any>>();
const mockDisable = jest.fn<(_code: string) => Promise<any>>();
const mockCancel = jest.fn<() => Promise<any>>();
const mockPassword = jest.fn<(_current: string, _next: string, _code: string) => Promise<any>>();
const mockRefresh = jest.fn<() => Promise<{ ok: boolean; error?: string }>>();
const mockEpoch = jest.fn<() => number>();
const mockHome = { offline: false };
const mockSession = {
  client: { requestEmailVerification: mockEmailRequest, confirmEmailVerification: mockEmailConfirm, setupTwoFactor: mockSetup, verifyTwoFactor: mockVerify, disableTwoFactor: mockDisable, cancelTwoFactorSetup: mockCancel, changePassword: mockPassword },
  user: { id: 'user-1', email_confirmed: false, two_factor_enabled: false, two_factor_type: '' },
  profile: { demo: false },
  refreshUser: mockRefresh,
  getSessionEpoch: mockEpoch,
};
jest.mock('@/state/HomeDataProvider', () => ({ useHomeData: () => mockHome }));
jest.mock('@/state/SessionProvider', () => ({ useSession: () => mockSession }));

beforeEach(() => {
  mockHome.offline = false;
  mockSession.user.two_factor_enabled = false;
  mockEmailRequest.mockReset().mockResolvedValue({ success: true });
  mockEmailConfirm.mockReset().mockResolvedValue({ success: true });
  mockSetup.mockReset().mockResolvedValue({ success: true, data: { secret: 'TESTKEY', qr_code_data_url: 'data:image/png;base64,YQ==' } });
  mockVerify.mockReset().mockResolvedValue({ success: true, data: { recovery_codes: ['TEST-ONE', 'TEST-TWO'] } });
  mockDisable.mockReset().mockResolvedValue({ success: true });
  mockCancel.mockReset().mockResolvedValue({ success: true });
  mockPassword.mockReset().mockResolvedValue({ success: true });
  mockRefresh.mockReset().mockResolvedValue({ ok: true });
  mockEpoch.mockReset().mockReturnValue(1);
});

test('verifies email using a single valid code', async () => {
  await render(<ProfileSecurity />);
  await fireEvent.press(screen.getByRole('button', { name: 'Email verification' }));
  await fireEvent.press(screen.getByText('Verify email'));
  await screen.findByLabelText('Email verification code');
  await fireEvent.changeText(screen.getByLabelText('Email verification code'), '12');
  await fireEvent.press(screen.getByText('Confirm email'));
  expect(screen.getByText('Enter the six-digit email code.')).toBeTruthy();
  expect(mockEmailConfirm).not.toHaveBeenCalled();
  await fireEvent.changeText(screen.getByLabelText('Email verification code'), '123456');
  await fireEvent.press(screen.getByText('Confirm email'));
  await waitFor(() => expect(mockRefresh).toHaveBeenCalled());
  expect(mockEmailConfirm).toHaveBeenCalledWith('user-1', '123456');
});

test('sets up an authenticator and displays recovery codes', async () => {
  await render(<ProfileSecurity />);
  await fireEvent.press(screen.getByRole('button', { name: 'Two-factor authentication' }));
  await fireEvent.press(screen.getByText('Set up 2FA'));
  await fireEvent.press(screen.getByText('Continue setup'));
  expect(await screen.findByText('Setup key: TESTKEY')).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText('2FA setup code'), '123456');
  await fireEvent.press(screen.getByText('Confirm 2FA'));
  expect(await screen.findByText('TEST-ONE')).toBeTruthy();
  expect(mockVerify).toHaveBeenCalledWith('123456', 'totp');
  expect(screen.queryByText('Setup key: TESTKEY')).toBeNull();
  await fireEvent.press(screen.getByText('I saved my recovery codes'));
  expect(screen.queryByText('TEST-ONE')).toBeNull();
});

test('requires a 2FA code for password changes when enabled', async () => {
  mockSession.user.two_factor_enabled = true;
  await render(<ProfileSecurity />);
  await fireEvent.press(screen.getByRole('button', { name: 'Password' }));
  await fireEvent.changeText(screen.getByLabelText('Current password'), 'old-password');
  await fireEvent.changeText(screen.getByLabelText('New password'), 'new-password');
  await fireEvent.changeText(screen.getByLabelText('Confirm new password'), 'new-password');
  await fireEvent.press(screen.getByText('Update password'));
  expect(screen.getByText('Enter your current 2FA code.')).toBeTruthy();
  expect(mockPassword).not.toHaveBeenCalled();
  await fireEvent.changeText(screen.getByLabelText('Password change 2FA code'), '123456');
  await fireEvent.press(screen.getByText('Update password'));
  await waitFor(() => expect(mockPassword).toHaveBeenCalledWith('old-password', 'new-password', '123456'));
  expect(await screen.findByText('Password updated.')).toBeTruthy();
});

test('disables security actions offline', async () => {
  mockHome.offline = true;
  await render(<ProfileSecurity />);
  await fireEvent.press(screen.getByRole('button', { name: 'Two-factor authentication' }));
  expect(screen.getByRole('button', { name: 'Set up 2FA' }).props.accessibilityState.disabled).toBe(true);
  expect(mockSetup).not.toHaveBeenCalled();
});

test('requires a valid code before disabling two-factor authentication', async () => {
  mockSession.user.two_factor_enabled = true;
  await render(<ProfileSecurity />);
  await fireEvent.press(screen.getByRole('button', { name: 'Two-factor authentication' }));
  await fireEvent.press(screen.getByText('Disable 2FA'));
  await fireEvent.press(screen.getByText('Confirm disable 2FA'));
  expect(mockDisable).not.toHaveBeenCalled();
  await fireEvent.changeText(screen.getByLabelText('Current 2FA code'), '123456');
  await fireEvent.press(screen.getByText('Confirm disable 2FA'));
  await waitFor(() => expect(mockDisable).toHaveBeenCalledWith('123456'));
  expect(mockRefresh).toHaveBeenCalled();
});

test('shows rejected setup codes without completing enrollment', async () => {
  mockVerify.mockResolvedValue({ success: false, error: 'Invalid code' });
  await render(<ProfileSecurity />);
  await fireEvent.press(screen.getByRole('button', { name: 'Two-factor authentication' }));
  await fireEvent.press(screen.getByText('Set up 2FA'));
  await fireEvent.press(screen.getByText('Continue setup'));
  await screen.findByLabelText('2FA setup code');
  await fireEvent.changeText(screen.getByLabelText('2FA setup code'), '123456');
  await fireEvent.press(screen.getByText('Confirm 2FA'));
  expect(await screen.findByText('Invalid code')).toBeTruthy();
  expect(mockRefresh).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText('Cancel 2FA setup'));
  await waitFor(() => expect(mockCancel).toHaveBeenCalled());
});

test('preserves an in-progress verification when its section is collapsed', async () => {
  await render(<ProfileSecurity />);
  const section = screen.getByRole('button', { name: 'Email verification' });
  await fireEvent.press(section);
  await fireEvent.press(screen.getByText('Verify email'));
  await fireEvent.changeText(await screen.findByLabelText('Email verification code'), '123');
  await fireEvent.press(section);
  await waitFor(() => expect(screen.queryByLabelText('Email verification code')).toBeNull());
  await fireEvent.press(section);
  expect((await screen.findByLabelText('Email verification code')).props.value).toBe('123');
  expect(section.props.accessibilityState.expanded).toBe(true);
});

test('does not expose setup details after the session changes', async () => {
  mockEpoch.mockReturnValueOnce(1).mockReturnValueOnce(2);
  await render(<ProfileSecurity />);
  await fireEvent.press(screen.getByRole('button', { name: 'Two-factor authentication' }));
  await fireEvent.press(screen.getByText('Set up 2FA'));
  await fireEvent.press(screen.getByText('Continue setup'));
  expect(await screen.findByText('Your session changed during this action.')).toBeTruthy();
  expect(screen.queryByText('Setup key: TESTKEY')).toBeNull();
  expect(mockRefresh).not.toHaveBeenCalled();
});

test('keeps validation feedback with its own security section', async () => {
  await render(<ProfileSecurity />);
  const email = screen.getByRole('button', { name: 'Email verification' });
  await fireEvent.press(email);
  await fireEvent.press(screen.getByText('Verify email'));
  await fireEvent.changeText(await screen.findByLabelText('Email verification code'), '12');
  await fireEvent.press(screen.getByText('Confirm email'));
  expect(screen.getByText('Enter the six-digit email code.')).toBeTruthy();
  await fireEvent.press(email);
  await waitFor(() => expect(screen.queryByText('Enter the six-digit email code.')).toBeNull());
  await fireEvent.press(screen.getByRole('button', { name: 'Password' }));
  expect(screen.queryByRole('alert')).toBeNull();
});

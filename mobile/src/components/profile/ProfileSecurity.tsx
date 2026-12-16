import { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';

import { Button, Field, SegmentedControl } from '@/components/ui/primitives';
import { ProfileDisclosure } from '@/components/profile/ProfileDisclosure';
import type { ApiResult } from '@/lib/clientTypes';
import { useHomeData } from '@/state/HomeDataProvider';
import { useSession } from '@/state/SessionProvider';
import { colors, spacing } from '@/theme/tokens';

type Method = 'totp' | 'email';
type Section = 'email' | 'twofactor' | 'password';

export function ProfileSecurity() {
  const { client, user, profile, refreshUser, getSessionEpoch } = useSession();
  const { offline } = useHomeData();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [feedbackSection, setFeedbackSection] = useState<Section>('email');
  const [emailPending, setEmailPending] = useState(false);
  const [emailCode, setEmailCode] = useState('');
  const [method, setMethod] = useState<Method>('totp');
  const [setup, setSetup] = useState<'choose' | 'verify' | null>(null);
  const [setupSecret, setSetupSecret] = useState('');
  const [setupQr, setSetupQr] = useState('');
  const [twoFactorCode, setTwoFactorCode] = useState('');
  const [disableOpen, setDisableOpen] = useState(false);
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordCode, setPasswordCode] = useState('');
  const unavailable = offline || !client || !user?.id || Boolean(profile?.demo);

  function check(result: ApiResult, fallback: string) {
    if (!result.success) throw new Error(`${result.error || fallback}${result.networkError ? ' The result may be unknown; check your account before retrying.' : ''}`);
  }
  function checkSession(epoch: number) {
    if (epoch !== getSessionEpoch()) throw new Error('Your session changed during this action.');
  }
  async function refreshAfter(message: string, epoch: number) {
    checkSession(epoch);
    const result = await refreshUser();
    if (!result.ok) throw new Error(`${message}, but ${result.error || 'account details could not be refreshed.'}`);
    setNotice(message);
  }
  async function run(label: string, operation: (epoch: number) => Promise<void>) {
    setFeedbackSection(label === 'email' ? 'email' : label === 'password' ? 'password' : 'twofactor');
    if (unavailable || busy) { setError('Account security is unavailable.'); return; }
    const epoch = getSessionEpoch();
    setBusy(label); setError(''); setNotice('');
    try { await operation(epoch); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Account action failed.'); }
    finally { setBusy(''); }
  }
  async function requestEmail() {
    if (!client || !user?.id) return;
    await run('email', async (epoch) => {
      check(await client.requestEmailVerification(user.id), 'Could not request an email code.');
      checkSession(epoch);
      setEmailPending(true);
      setNotice('A verification code was sent to your email.');
    });
  }
  async function confirmEmail() {
    if (!client || !user?.id) return;
    setFeedbackSection('email');
    if (!/^\d{6}$/.test(emailCode.trim())) { setError('Enter the six-digit email code.'); return; }
    await run('email', async (epoch) => {
      check(await client.confirmEmailVerification(user.id, emailCode.trim()), 'Could not verify email.');
      checkSession(epoch);
      setEmailPending(false); setEmailCode('');
      await refreshAfter('Email verified', epoch);
    });
  }
  async function beginSetup() {
    if (!client) return;
    await run('setup', async (epoch) => {
      if (method === 'email') {
        check(await client.requestTwoFactorEmail(), 'Could not request a 2FA code.');
        checkSession(epoch);
        setSetup('verify');
        setNotice('A verification code was sent to your email.');
      } else {
        const result = await client.setupTwoFactor();
        check(result, 'Could not start authenticator setup.');
        checkSession(epoch);
        const secret = typeof result.data?.secret === 'string' ? result.data.secret.trim() : '';
        const qr = typeof result.data?.qr_code_data_url === 'string' && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(result.data.qr_code_data_url) ? result.data.qr_code_data_url : '';
        setSetupSecret(secret); setSetupQr(qr); setSetup('verify');
        if (!secret && !qr) throw new Error('The server did not provide authenticator setup details. Cancel setup and try again.');
      }
    });
  }
  async function cancelSetup() {
    if (!client) return;
    await run('setup', async (epoch) => {
      check(await client.cancelTwoFactorSetup(), 'Could not cancel 2FA setup.');
      checkSession(epoch);
      setSetup(null); setSetupSecret(''); setSetupQr(''); setTwoFactorCode('');
    });
  }
  async function verifySetup() {
    if (!client) return;
    setFeedbackSection('twofactor');
    if (!/^\d{6}$/.test(twoFactorCode.trim())) { setError('Enter a six-digit 2FA code.'); return; }
    await run('setup', async (epoch) => {
      const result = await client.verifyTwoFactor(twoFactorCode.trim(), method);
      check(result, 'Could not verify 2FA.');
      checkSession(epoch);
      const codes = Array.isArray(result.data?.recovery_codes) ? result.data.recovery_codes.filter((code): code is string => typeof code === 'string' && Boolean(code)) : [];
      setRecoveryCodes(codes);
      setSetup(null); setSetupSecret(''); setSetupQr(''); setTwoFactorCode('');
      await refreshAfter('Two-factor authentication enabled', epoch);
      if (!codes.length) setError('2FA was enabled, but the server did not return recovery codes.');
    });
  }
  async function disableTwoFactor() {
    if (!client) return;
    setFeedbackSection('twofactor');
    if (!/^\d{6}$/.test(twoFactorCode.trim())) { setError('Enter your six-digit 2FA code.'); return; }
    await run('disable', async (epoch) => {
      check(await client.disableTwoFactor(twoFactorCode.trim()), 'Could not disable 2FA.');
      checkSession(epoch);
      setDisableOpen(false); setTwoFactorCode(''); setRecoveryCodes([]);
      await refreshAfter('Two-factor authentication disabled', epoch);
    });
  }
  async function changePassword() {
    if (!client) return;
    setFeedbackSection('password');
    if (!currentPassword || !newPassword || !confirmPassword) { setError('Complete all password fields.'); return; }
    if (newPassword !== confirmPassword) { setError('New passwords do not match.'); return; }
    if (newPassword === currentPassword || newPassword.length < 8) { setError('Use a different password of at least 8 characters.'); return; }
    if (user?.two_factor_enabled && !passwordCode.trim()) { setError('Enter your current 2FA code.'); return; }
    await run('password', async (epoch) => {
      check(await client.changePassword(currentPassword, newPassword, passwordCode.trim()), 'Could not change password.');
      checkSession(epoch);
      setCurrentPassword(''); setNewPassword(''); setConfirmPassword(''); setPasswordCode('');
      setNotice('Password updated.');
    });
  }

  const feedback = (section: Section) => feedbackSection === section ? <>
    {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    {notice ? <Text accessibilityLiveRegion="polite" style={styles.notice}>{notice}</Text> : null}
  </> : null;
  const emailStatus = typeof user?.email_confirmed !== 'boolean' ? 'Status unavailable' : user.email_confirmed ? 'Verified' : 'Not verified';
  const twoFactorStatus = typeof user?.two_factor_enabled !== 'boolean' ? 'Status unavailable' : user.two_factor_enabled ? `Enabled${user.two_factor_type ? ` · ${user.two_factor_type}` : ''}` : 'Not enabled';

  return <View style={styles.sections}>
    {profile?.demo ? <Text style={styles.muted}>Security settings are unavailable in the demo home.</Text> : offline || !client ? <Text style={styles.muted}>Reconnect to manage account security.</Text> : null}
    <ProfileDisclosure title="Email verification" detail={emailStatus} icon="mail-outline">
    <Text style={styles.muted}>{typeof user?.email_confirmed !== 'boolean' ? 'Reconnect to view email verification status.' : user.email_confirmed ? 'Your email is verified.' : 'Verify your email to secure account recovery.'}</Text>
    {user?.email_confirmed === false && !emailPending ? <Button title="Verify email" variant="secondary" disabled={unavailable || Boolean(busy)} onPress={() => void requestEmail()} /> : null}
    {emailPending ? <><Field label="Email verification code" value={emailCode} onChangeText={setEmailCode} keyboardType="number-pad" autoComplete="one-time-code" editable={!unavailable && !busy} /><Button title="Confirm email" loading={busy === 'email'} disabled={unavailable || Boolean(busy)} onPress={() => void confirmEmail()} /></> : null}
    {feedback('email')}
    </ProfileDisclosure>
    <ProfileDisclosure title="Two-factor sign-in" accessibilityLabel="Two-factor authentication" detail={twoFactorStatus} icon="shield-checkmark-outline">
    <Text style={styles.muted}>{typeof user?.two_factor_enabled !== 'boolean' ? 'Reconnect to view two-factor status.' : user.two_factor_enabled ? 'An additional verification step protects your account.' : 'Add a second step to protect your account.'}</Text>
    {user?.two_factor_enabled === false && !setup && !recoveryCodes.length ? <Button title="Set up 2FA" variant="secondary" disabled={unavailable || Boolean(busy)} onPress={() => setSetup('choose')} /> : null}
    {setup === 'choose' ? <>
      <SegmentedControl label="2FA method" value={method} onChange={setMethod} options={[{ value: 'totp', label: 'Authenticator' }, { value: 'email', label: 'Email' }]} />
      <Button title="Continue setup" loading={busy === 'setup'} disabled={unavailable || Boolean(busy)} onPress={() => void beginSetup()} />
      <Button title="Cancel" variant="secondary" disabled={Boolean(busy)} onPress={() => setSetup(null)} />
    </> : null}
    {setup === 'verify' ? <>
      <Text style={styles.muted}>{method === 'totp' ? 'Scan the QR code on another device or enter the setup key in your authenticator. Keep it private.' : 'Enter the code sent to your email.'}</Text>
      {setupQr ? <Image accessibilityLabel="Authenticator setup QR code" source={{ uri: setupQr }} style={styles.qr} /> : null}
      {setupSecret ? <Text selectable style={styles.secret}>Setup key: {setupSecret}</Text> : null}
      <Field label="2FA setup code" value={twoFactorCode} onChangeText={setTwoFactorCode} keyboardType="number-pad" autoComplete="one-time-code" editable={!unavailable && !busy} />
      <Button title="Confirm 2FA" loading={busy === 'setup'} disabled={unavailable || Boolean(busy)} onPress={() => void verifySetup()} />
      <Button title="Cancel 2FA setup" variant="secondary" disabled={unavailable || Boolean(busy)} onPress={() => void cancelSetup()} />
    </> : null}
    {user?.two_factor_enabled && !disableOpen ? <Button title="Disable 2FA" variant="secondary" disabled={unavailable || Boolean(busy)} onPress={() => setDisableOpen(true)} /> : null}
    {disableOpen ? <>
      <Text style={styles.muted}>Disabling 2FA also removes your recovery codes.</Text>
      <Field label="Current 2FA code" value={twoFactorCode} onChangeText={setTwoFactorCode} keyboardType="number-pad" autoComplete="one-time-code" editable={!unavailable && !busy} />
      <Button title="Confirm disable 2FA" variant="danger" loading={busy === 'disable'} disabled={unavailable || Boolean(busy)} onPress={() => void disableTwoFactor()} />
      <Button title="Cancel disabling 2FA" variant="secondary" disabled={Boolean(busy)} onPress={() => { setDisableOpen(false); setTwoFactorCode(''); }} />
    </> : null}
    {recoveryCodes.length ? <View style={styles.recovery}><Text style={styles.title}>Save your recovery codes</Text><Text style={styles.muted}>These codes are shown only once. Store them somewhere safe before leaving this screen.</Text>{recoveryCodes.map((code) => <Text key={code} selectable style={styles.secret}>{code}</Text>)}<Button title="I saved my recovery codes" variant="secondary" onPress={() => setRecoveryCodes([])} /></View> : null}
    {feedback('twofactor')}
    </ProfileDisclosure>
    <ProfileDisclosure title="Password" detail="Change your password" icon="key-outline">
    {(close) => <>
      <Field label="Current password" value={currentPassword} onChangeText={setCurrentPassword} secureTextEntry autoComplete="current-password" editable={!unavailable && !busy} />
      {user?.two_factor_enabled ? <Field label="Password change 2FA code" value={passwordCode} onChangeText={setPasswordCode} autoCapitalize="none" editable={!unavailable && !busy} /> : null}
      <Field label="New password" value={newPassword} onChangeText={setNewPassword} secureTextEntry autoComplete="new-password" editable={!unavailable && !busy} />
      <Field label="Confirm new password" value={confirmPassword} onChangeText={setConfirmPassword} secureTextEntry autoComplete="new-password" editable={!unavailable && !busy} />
      <Button title="Update password" loading={busy === 'password'} disabled={unavailable || Boolean(busy)} onPress={() => void changePassword()} />
      <Button title="Cancel password change" variant="secondary" disabled={Boolean(busy)} onPress={() => { setCurrentPassword(''); setNewPassword(''); setConfirmPassword(''); setPasswordCode(''); setError(''); setNotice(''); close(); }} />
      {feedback('password')}
    </>}
    </ProfileDisclosure>
  </View>;
}

const styles = StyleSheet.create({
  sections: { gap: spacing.sm },
  title: { color: colors.text, fontSize: 15, fontWeight: '700' },
  muted: { color: colors.muted, fontSize: 13, lineHeight: 20 },
  error: { color: colors.danger, lineHeight: 20 },
  notice: { color: colors.primaryLight, lineHeight: 20 },
  qr: { width: 180, height: 180, backgroundColor: '#ffffff', alignSelf: 'center' },
  secret: { color: colors.text, fontSize: 14, lineHeight: 22 },
  recovery: { gap: spacing.sm, padding: spacing.md, backgroundColor: colors.surfaceDeep, borderRadius: 12 },
});

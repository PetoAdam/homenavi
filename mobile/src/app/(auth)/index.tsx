import { useState } from 'react';
import * as WebBrowser from 'expo-web-browser';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Card, Field, Icon, IconBubble, Wordmark } from '@/components/ui/primitives';
import { ServerProfile } from '@/lib/serverProfileStore';
import { supportsMobileGoogleSignIn } from '@/lib/pkce';
import { useSession } from '@/state/SessionProvider';
import { colors, radii, spacing } from '@/theme/tokens';

function AuthShell({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const [legalError, setLegalError] = useState('');
  const openLegalPage = async (page: 'privacy' | 'terms') => {
    setLegalError('');
    try {
      await WebBrowser.openBrowserAsync(`https://www.homenavi.org/${page}`);
    } catch {
      setLegalError('The browser could not be opened.');
    }
  };
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.root}>
      <ScrollView testID="auth-scroll" keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content, { paddingTop: insets.top + spacing.md, paddingBottom: insets.bottom + spacing.xxxl, paddingLeft: insets.left + spacing.xxl, paddingRight: insets.right + spacing.xxl }]}>
        <Wordmark size={18} />
        <View style={styles.body}>{children}</View>
        <View style={styles.legal}>
          <Text style={styles.note}>Project information is in draft. Your server operator may provide a separate privacy notice.</Text>
          <View style={styles.row}>
            <Pressable accessibilityRole="link" accessibilityHint="Opens in your browser" onPress={() => void openLegalPage('privacy')}><Text style={styles.link}>Privacy (draft)</Text></Pressable>
            <Pressable accessibilityRole="link" accessibilityHint="Opens in your browser" onPress={() => void openLegalPage('terms')}><Text style={styles.link}>Terms (draft)</Text></Pressable>
          </View>
          {legalError ? <Text accessibilityRole="alert" style={styles.error}>{legalError}</Text> : null}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function ServerSetup() {
  const { validateServer, confirmServer, connectDemoServer, defaultServerUrl, error: sessionError } = useSession();
  const [address, setAddress] = useState(defaultServerUrl);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(sessionError);
  const [candidate, setCandidate] = useState<ServerProfile | null>(null);

  const submit = async () => {
    setBusy(true);
    setError('');
    setCandidate(null);
    const result = await validateServer(address);
    setBusy(false);
    if (!result.ok || !result.profile) setError(result.error || 'The server could not be validated.');
    else setCandidate(result.profile);
  };

  return (
    <AuthShell>
      <View style={styles.setupIntro}><IconBubble name="home-outline" /><Text style={styles.step}>STEP 1 OF 2 · YOUR SERVER</Text></View>
      <Text accessibilityRole="header" style={styles.title}>Connect to your home</Text>
      <Text style={styles.lead}>Your home, your server. Enter your HomeNavi address and we&apos;ll check the connection before you sign in.</Text>
      {candidate ? (
        <Card style={styles.confirm}>
          <View style={styles.row}><Icon name="shield-checkmark-outline" color={colors.primaryLight} /><Text style={styles.confirmTitle}>{candidate.displayName}</Text></View>
          <Text style={styles.muted}>{candidate.baseUrl}{candidate.version ? ` · Version ${candidate.version}` : ''}</Text>
          {candidate.baseUrl.startsWith('http://') ? <Text accessibilityRole="alert" style={styles.error}>This local connection is unencrypted. Only continue on a network you trust.</Text> : null}
          <Text style={styles.muted}>Sign in with {[candidate.auth.password && 'email and password', candidate.auth.google && 'Google'].filter(Boolean).join(' or ')}.</Text>
          <Button title="Use this server" icon="arrow-forward" onPress={() => { void confirmServer(candidate).catch((reason) => setError(reason instanceof Error ? reason.message : 'Server could not be selected.')); }} />
          {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
          <Button title="Choose another address" variant="text" onPress={() => setCandidate(null)} />
        </Card>
      ) : (
        <Card tone="deep" style={styles.setupCard}>
          <Text style={styles.optionTitle}>Your server</Text>
          <Text style={styles.muted}>Use the address you normally open in your browser.</Text>
          <Field label="Server address" value={address} onChangeText={(value) => { setAddress(value); setError(''); }} placeholder="https://home.example.com" autoCapitalize="none" autoCorrect={false} keyboardType="url" textContentType="URL" returnKeyType="go" onSubmitEditing={() => void submit()} hint="Use the full https:// address of your HomeNavi server." error={error} />
          <Button title="Continue" icon="arrow-forward" loading={busy} disabled={!address.trim()} onPress={() => void submit()} />
        </Card>
      )}
      <View style={styles.divider}><View style={styles.line} /><Text style={styles.muted}>or</Text><View style={styles.line} /></View>
      <Pressable accessibilityRole="button" accessibilityHint="Opens a sample home with example devices. No server is contacted." onPress={() => { void connectDemoServer().catch((reason) => setError(reason instanceof Error ? reason.message : 'Demo home could not be opened.')); }} style={({ pressed }) => [styles.option, pressed && styles.pressed]}>
        <IconBubble name="sparkles-outline" tone="warm" />
        <View style={styles.flex}><Text style={styles.optionTitle}>Explore the demo home</Text><Text style={styles.muted}>Try HomeNavi with sample devices. Nothing is sent to a server.</Text></View>
        <Icon name="chevron-forward" color={colors.muted} />
      </Pressable>
      <View style={styles.discoveryNote}><Icon name="scan-outline" size={18} color={colors.muted} /><Text style={[styles.note, styles.flex]}>On a local network, connect to the same network as your server and enter its address above.</Text></View>
    </AuthShell>
  );
}

function SignIn() {
  const { profile, signIn, signInWithGoogle, requestPasswordReset, changeServer, error: sessionError } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState<'' | 'password' | 'google' | 'reset'>('');
  const [error, setError] = useState(sessionError);
  const [notice, setNotice] = useState('');
  const auth = profile?.auth;

  const run = async (kind: 'password' | 'google' | 'reset', action: () => Promise<{ ok: boolean; error?: string }>, successNotice = '') => {
    setBusy(kind);
    setError('');
    setNotice('');
    const result = await action();
    setBusy('');
    if (!result.ok) setError(result.error || 'Something went wrong.');
    else if (successNotice) setNotice(successNotice);
  };

  return (
    <AuthShell>
      <Pressable accessibilityRole="button" accessibilityLabel="Change server" onPress={() => void changeServer()} style={styles.back}><Icon name="chevron-back" color={colors.primaryLight} /><Text style={styles.link}>Server</Text></Pressable>
      <Text accessibilityRole="header" style={styles.title}>Welcome back</Text>
      <Text style={styles.lead}>Sign in to {profile?.displayName || 'HomeNavi'}.</Text>
      <Card tone="deep" style={styles.server}><Text style={styles.muted}>Connecting to</Text><Text style={styles.serverUrl}>{profile?.demo ? 'Demo home · sample data' : profile?.baseUrl}</Text></Card>
      {profile?.demo ? (
        <View style={styles.form}>
          <Text style={styles.muted}>The demo home uses sample data and does not need a password.</Text>
          <Button title="Open demo home" icon="arrow-forward" loading={busy === 'password'} onPress={() => void run('password', () => signIn('demo@example.com', 'demo'))} />
        </View>
      ) : null}
      {!profile?.demo && auth?.password ? (
        <View style={styles.form}>
          <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" textContentType="username" autoComplete="email" />
          <View>
            <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry={!showPassword} textContentType="password" autoComplete="current-password" returnKeyType="go" onSubmitEditing={() => void run('password', () => signIn(email, password))} />
            <Pressable accessibilityRole="button" accessibilityLabel={showPassword ? 'Hide password' : 'Show password'} onPress={() => setShowPassword((value) => !value)} style={styles.showPassword}><Text style={styles.link}>{showPassword ? 'Hide' : 'Show'}</Text></Pressable>
          </View>
          {auth.passwordReset ? <Pressable accessibilityRole="button" accessibilityState={{ disabled: !email.trim() }} disabled={!email.trim()} onPress={() => void run('reset', () => requestPasswordReset(email), 'If the account exists, reset instructions were sent by email.')} style={styles.forgot}><Text style={[styles.link, !email.trim() && styles.disabledText]}>{busy === 'reset' ? 'Sending…' : 'Forgot password?'}</Text></Pressable> : null}
          <Button title="Sign in" icon="arrow-forward" loading={busy === 'password'} disabled={!email.trim() || !password} onPress={() => void run('password', () => signIn(email, password))} />
        </View>
      ) : null}
      {!profile?.demo && auth?.google ? supportsMobileGoogleSignIn() ? <Button title="Continue with Google" icon="logo-google" variant="secondary" loading={busy === 'google'} onPress={() => void run('google', signInWithGoogle)} /> : <Text style={styles.muted}>Google sign-in is unavailable on this device. Choose another sign-in method if offered.</Text> : null}
      {error || sessionError ? <Text accessibilityRole="alert" style={styles.error}>{error || sessionError}</Text> : null}
      {notice ? <Text accessibilityLiveRegion="polite" style={styles.notice}>{notice}</Text> : null}
      {!profile?.demo && !auth?.password && !auth?.google ? <Text style={styles.error}>This server does not offer a sign-in method supported by the mobile app.</Text> : null}
    </AuthShell>
  );
}

function TwoFactor() {
  const { finishTwoFactor, cancelTwoFactor, pendingTwoFactorType } = useSession();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async () => {
    setBusy(true);
    setError('');
    const result = await finishTwoFactor(code);
    setBusy(false);
    if (!result.ok) setError(result.error || 'Verification failed.');
  };
  return (
    <AuthShell>
      <Pressable accessibilityRole="button" accessibilityLabel="Back to sign in" onPress={cancelTwoFactor} style={styles.back}><Icon name="chevron-back" color={colors.primaryLight} /><Text style={styles.link}>Sign in</Text></Pressable>
      <IconBubble name="key-outline" />
      <Text accessibilityRole="header" style={styles.title}>Verify sign-in</Text>
      <Text style={styles.lead}>{pendingTwoFactorType === 'email' ? 'Enter the code sent to your email.' : 'Enter the code from your authenticator app or a recovery code.'}</Text>
      <View style={styles.form}>
        <Field label="Verification code" value={code} onChangeText={setCode} autoCapitalize="none" autoCorrect={false} textContentType="oneTimeCode" autoComplete="one-time-code" returnKeyType="go" onSubmitEditing={() => void submit()} error={error} />
        <Button title="Verify" loading={busy} disabled={!code.trim()} onPress={() => void submit()} />
      </View>
    </AuthShell>
  );
}

function BlockingState({ kind }: { kind: 'forbidden' | 'unreachable' }) {
  const { profile, error, retry, signOut, changeServer, offlineAvailable, offlineCacheBusy, offlineCacheError, viewOffline } = useSession();
  const [unlockError, setUnlockError] = useState('');
  const forbidden = kind === 'forbidden';
  return (
    <AuthShell>
      <IconBubble name={forbidden ? 'lock-closed-outline' : 'cloud-offline-outline'} tone={forbidden ? 'neutral' : 'warm'} />
      <Text accessibilityRole="header" style={styles.title}>{forbidden ? 'Access unavailable' : 'Can’t reach HomeNavi'}</Text>
      <Text style={styles.lead}>{forbidden ? 'Your account does not have access to this home. Ask a home administrator to grant access, or sign in with another account.' : `${error || 'The server could not be reached.'} Your session was not removed.`}</Text>
      <Card tone="deep" style={styles.server}><Text style={styles.muted}>Server</Text><Text style={styles.serverUrl}>{profile?.demo ? 'Demo home' : profile?.baseUrl}</Text></Card>
      {forbidden ? <Button title="Sign in with another account" icon="person-outline" onPress={() => void signOut()} /> : <Button title="Try again" icon="refresh" onPress={() => void retry()} />}
      {!forbidden && offlineAvailable ? <Button title="View cached home" icon="cloud-offline-outline" variant="secondary" loading={offlineCacheBusy} onPress={() => { void viewOffline().then((result) => { if (!result.ok) setUnlockError(result.error || 'Saved data could not be opened.'); }); }} /> : null}
      {unlockError || offlineCacheError ? <Text accessibilityRole="alert" style={styles.error}>{unlockError || offlineCacheError}</Text> : null}
      <Button title="Change server" variant="secondary" onPress={() => void changeServer()} />
    </AuthShell>
  );
}

export default function AuthFlow() {
  const { status } = useSession();
  if (status === 'needs-server') return <ServerSetup />;
  if (status === 'two-factor') return <TwoFactor />;
  if (status === 'forbidden' || status === 'unreachable') return <BlockingState kind={status} />;
  return <SignIn />;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { flexGrow: 1 },
  body: { width: '100%', maxWidth: 460, alignSelf: 'center', marginTop: 42, gap: spacing.lg },
  legal: { width: '100%', maxWidth: 460, alignSelf: 'center', marginTop: spacing.xxl, gap: spacing.md },
  setupIntro: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  step: { color: colors.primaryLight, fontSize: 11, fontWeight: '800', letterSpacing: 0.8 },
  setupCard: { gap: spacing.md },
  discoveryNote: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  title: { color: colors.text, fontSize: 31, fontWeight: '800', letterSpacing: -1.2 },
  lead: { color: colors.muted, fontSize: 15, lineHeight: 22, marginTop: -4 },
  form: { gap: spacing.lg },
  muted: { color: colors.muted, fontSize: 13, lineHeight: 19 },
  note: { color: colors.muted, fontSize: 12, lineHeight: 18 },
  confirm: { gap: spacing.md },
  confirmTitle: { color: colors.text, fontSize: 18, fontWeight: '800' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  divider: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  line: { flex: 1, height: 1, backgroundColor: colors.border },
  option: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: 14, borderRadius: radii.xl, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  optionTitle: { color: colors.text, fontWeight: '700', fontSize: 15 },
  flex: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.75 },
  back: { flexDirection: 'row', alignItems: 'center', minHeight: 44, alignSelf: 'flex-start', marginLeft: -6, marginBottom: -spacing.sm },
  link: { color: colors.primaryLight, fontWeight: '700', fontSize: 14 },
  disabledText: { opacity: 0.5 },
  server: { gap: 4 },
  serverUrl: { color: colors.text, fontWeight: '700', fontSize: 14 },
  showPassword: { position: 'absolute', right: 6, top: 28, minHeight: 44, minWidth: 54, alignItems: 'center', justifyContent: 'center' },
  forgot: { alignSelf: 'flex-end', minHeight: 44, justifyContent: 'center', marginTop: -spacing.sm },
  error: { color: colors.danger, fontSize: 14, lineHeight: 20 },
  notice: { color: colors.primaryLight, fontSize: 14, lineHeight: 20 },
});

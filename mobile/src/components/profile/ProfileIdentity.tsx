import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';

import { Button, Card, Field, Icon, useReducedMotion } from '@/components/ui/primitives';
import { profilePhotoForm } from '@/components/profile/profilePhoto';
import { ProfileAvatar, resolveProfilePictureUrl } from '@/components/profile/ProfileAvatar';
import { useHomeData } from '@/state/HomeDataProvider';
import { useSession } from '@/state/SessionProvider';
import { colors, spacing } from '@/theme/tokens';

function releasePhotoUri(uri: string) {
  if (uri.startsWith('blob:') && typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(uri);
}

export function ProfileIdentity() {
  const { user, client, profile, refreshUser, getSessionEpoch } = useSession();
  const { offline } = useHomeData();
  const [editing, setEditing] = useState(false);
  const [first, setFirst] = useState(user?.first_name || '');
  const [last, setLast] = useState(user?.last_name || '');
  const [busy, setBusy] = useState<'' | 'profile' | 'avatar' | 'photo' | 'refresh'>('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [failedUrl, setFailedUrl] = useState('');
  const [avatarRevision, setAvatarRevision] = useState(0);
  const [demoPhoto, setDemoPhoto] = useState('');
  const demoPhotoRef = useRef('');
  const [editProgress] = useState(() => new Animated.Value(0));
  const reducedMotion = useReducedMotion();
  useEffect(() => () => releasePhotoUri(demoPhotoRef.current), []);
  useEffect(() => () => editProgress.stopAnimation(), [editProgress]);
  const url = demoPhoto || resolveProfilePictureUrl(user?.profile_picture_url, profile?.baseUrl);

  async function save() {
    if (!client || !user?.id || offline || busy) { setError('Account changes are unavailable offline.'); return; }
    if (!first.trim() || !last.trim()) { setError('First and last names are required.'); return; }
    const epoch = getSessionEpoch();
    setBusy('profile'); setError(''); setNotice('');
    try {
      const result = await client.patchUser(user.id, { first_name: first.trim(), last_name: last.trim() });
      if (!result.success) throw new Error(`${result.error || 'Could not update your profile.'}${result.networkError ? ' The change may have been saved; refresh before retrying.' : ''}`);
      if (epoch !== getSessionEpoch()) throw new Error('Your session changed after the profile was saved.');
      const refreshed = await refreshUser();
      if (!refreshed.ok) throw new Error(`Profile saved, but ${refreshed.error || 'account details could not be refreshed.'}`);
      setEditing(false);
      setNotice('Profile updated.');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not update your profile.'); }
    finally { setBusy(''); }
  }
  async function generateAvatar() {
    if (!client || offline || busy) { setError('Avatar generation is unavailable offline.'); return; }
    const epoch = getSessionEpoch();
    setBusy('avatar'); setError(''); setNotice('');
    try {
      const result = await client.generateAvatar();
      if (!result.success) throw new Error(`${result.error || 'Could not generate an avatar.'}${result.networkError ? ' The avatar may have changed; refresh before retrying.' : ''}`);
      if (epoch !== getSessionEpoch()) throw new Error('Your session changed after the avatar was generated.');
      const refreshed = await refreshUser();
      if (!refreshed.ok) throw new Error(`Avatar generated, but ${refreshed.error || 'account details could not be refreshed.'}`);
      setFailedUrl(''); setAvatarRevision((value) => value + 1);
      setNotice('Avatar updated.');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not generate an avatar.'); }
    finally { setBusy(''); }
  }
  async function reload() {
    if (!client || offline || busy) { setError('Account details are unavailable offline.'); return; }
    setBusy('refresh'); setError(''); setNotice('');
    try {
      const result = await refreshUser();
      if (!result.ok) throw new Error(result.error || 'Could not refresh account details.');
      setFailedUrl(''); setAvatarRevision((value) => value + 1);
      setNotice('Account details refreshed.');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not refresh account details.'); }
    finally { setBusy(''); }
  }
  async function uploadPhoto() {
    if (!client || offline || busy) { setError('Photo uploads are unavailable offline.'); return; }
    const epoch = getSessionEpoch();
    let selectedUri = '';
    setBusy('photo'); setError(''); setNotice('');
    try {
      const selected = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.85 });
      selectedUri = selected.canceled ? '' : selected.assets[0]?.uri || '';
      if (epoch !== getSessionEpoch()) throw new Error('Your session changed. Select the photo again.');
      if (selected.canceled) return;
      const asset = selected.assets[0];
      if (!asset) throw new Error('No photo was selected.');
      const form = profilePhotoForm(asset);
      if (profile?.demo) {
        releasePhotoUri(demoPhotoRef.current);
        demoPhotoRef.current = selectedUri;
        selectedUri = '';
        setDemoPhoto(asset.uri);
        setFailedUrl(''); setAvatarRevision((value) => value + 1);
        setNotice('Photo previewed in the demo; it was not uploaded.');
        return;
      }
      const result = await client.uploadProfilePicture(form);
      if (!result.success) throw new Error(`${result.error || 'Could not upload your photo.'}${result.networkError ? ' The photo may have been saved; refresh before retrying.' : ''}`);
      if (epoch !== getSessionEpoch()) throw new Error('Your session changed after the photo was uploaded.');
      const refreshed = await refreshUser();
      if (!refreshed.ok) throw new Error(`Photo uploaded, but ${refreshed.error || 'account details could not be refreshed.'}`);
      setFailedUrl('');
      setAvatarRevision((value) => value + 1);
      setNotice('Profile photo updated.');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not upload your photo.'); }
    finally { releasePhotoUri(selectedUri); setBusy(''); }
  }

  return <Card style={styles.card}>
    <View style={styles.identity}>
      <ProfileAvatar uri={url} firstName={user?.first_name} lastName={user?.last_name} userName={user?.user_name} size={64} radius={22} label="Profile picture" retryKey={avatarRevision} onImageError={setFailedUrl} />
      <View style={styles.flex}>
        <Text style={styles.name}>{[user?.first_name, user?.last_name].filter(Boolean).join(' ') || user?.user_name || 'Account'}</Text>
        {user?.user_name ? <Text style={styles.username}>@{user.user_name}</Text> : null}
        <Text style={styles.muted}>{user?.email || 'Account details unavailable'}</Text>
      </View>
      {!editing ? <Pressable accessibilityRole="button" accessibilityLabel="Refresh account" accessibilityState={{ disabled: offline || !client || Boolean(busy), busy: busy === 'refresh' }} disabled={offline || !client || Boolean(busy)} onPress={() => void reload()} style={styles.refresh}>{busy === 'refresh' ? <ActivityIndicator size="small" color={colors.primaryLight} /> : <Icon name="refresh-outline" size={19} color={colors.muted} />}</Pressable> : null}
    </View>
    {user?.profile_picture_url && (!url || failedUrl === url) ? <Text style={styles.muted}>Profile picture could not be loaded.</Text> : null}
    {editing ? <Animated.View style={[styles.editForm, { opacity: editProgress, transform: [{ translateY: editProgress.interpolate({ inputRange: [0, 1], outputRange: [-5, 0] }) }] }]}>
      <Field label="First name" value={first} onChangeText={setFirst} editable={!busy && !offline} autoCapitalize="words" />
      <Field label="Last name" value={last} onChangeText={setLast} editable={!busy && !offline} autoCapitalize="words" />
      <Button title="Save profile" loading={busy === 'profile'} disabled={offline} onPress={() => void save()} />
      <Button title="Cancel editing" variant="secondary" disabled={Boolean(busy)} onPress={() => { setFirst(user?.first_name || ''); setLast(user?.last_name || ''); setError(''); setEditing(false); }} />
    </Animated.View> : <>
      <View style={styles.actions}>
        <Pressable accessibilityRole="button" accessibilityLabel="Edit profile" accessibilityState={{ disabled: offline || !client || Boolean(busy) }} disabled={offline || !client || Boolean(busy)} onPress={() => { setFirst(user?.first_name || ''); setLast(user?.last_name || ''); setEditing(true); editProgress.setValue(reducedMotion ? 1 : 0); if (!reducedMotion) Animated.timing(editProgress, { toValue: 1, duration: 180, useNativeDriver: Platform.OS !== 'web' }).start(); }} style={({ pressed }) => [styles.action, (offline || !client || Boolean(busy)) && styles.disabled, pressed && styles.pressed]}><Icon name="create-outline" size={17} color={colors.text} /><Text style={styles.actionText}>Edit profile</Text></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Choose profile photo" accessibilityState={{ disabled: offline || !client || Boolean(busy), busy: busy === 'photo' }} disabled={offline || !client || Boolean(busy)} onPress={() => void uploadPhoto()} style={({ pressed }) => [styles.action, (offline || !client || Boolean(busy)) && styles.disabled, pressed && styles.pressed]}>{busy === 'photo' ? <ActivityIndicator size="small" color={colors.text} /> : <Icon name="camera-outline" size={17} color={colors.text} />}<Text style={styles.actionText}>Change photo</Text></Pressable>
      </View>
      {!profile?.demo ? <Pressable accessibilityRole="button" accessibilityLabel="Generate avatar" accessibilityState={{ disabled: offline || !client || Boolean(busy), busy: busy === 'avatar' }} disabled={offline || !client || Boolean(busy)} onPress={() => void generateAvatar()} style={({ pressed }) => [styles.generate, (offline || !client || Boolean(busy)) && styles.disabled, pressed && styles.pressed]}>{busy === 'avatar' ? <ActivityIndicator size="small" color={colors.primaryLight} /> : <Icon name="sparkles-outline" size={16} color={colors.primaryLight} />}<Text style={styles.generateText}>Generate an avatar instead</Text></Pressable> : null}
    </>}
    {profile?.demo ? <Text style={styles.muted}>Profile edits affect only the demo home.</Text> : null}
    {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    {notice ? <Text accessibilityLiveRegion="polite" style={styles.notice}>{notice}</Text> : null}
  </Card>;
}

const styles = StyleSheet.create({
  card: { gap: spacing.md, padding: spacing.lg },
  editForm: { gap: spacing.md },
  identity: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  flex: { flex: 1, minWidth: 0 },
  name: { color: colors.text, fontSize: 18, fontWeight: '700' },
  username: { color: colors.primaryLight, fontSize: 13, marginTop: 2 },
  refresh: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', alignSelf: 'flex-start', marginRight: -10, marginTop: -8 },
  actions: { flexDirection: 'row', gap: spacing.sm },
  action: { flex: 1, minHeight: 44, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceDeep, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: spacing.xs },
  actionText: { color: colors.text, fontSize: 13, fontWeight: '700' },
  generate: { minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 6 },
  generateText: { color: colors.primaryLight, fontSize: 13, fontWeight: '600' },
  disabled: { opacity: 0.45 },
  pressed: { opacity: 0.7 },
  muted: { color: colors.muted, fontSize: 13, lineHeight: 20 },
  error: { color: colors.danger, lineHeight: 20 },
  notice: { color: colors.primaryLight, lineHeight: 20 },
});

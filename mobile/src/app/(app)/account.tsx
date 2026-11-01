import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { RefreshControl, Text, View } from 'react-native';
import { Brand, Button, DataRow, Message, Page, styles } from '../../components/ui';
import { useSession } from '../../context/SessionContext';
import { useColors } from '../../context/ThemeContext';
import { pesos } from '../../lib/discovery';
import { AddressDialog, PasswordDialog, ProfileDetailsDialog } from '../../components/AccountEditDialogs';
import PhotoDialog from '../../components/PhotoDialog';
import ProfileAvatar from '../../components/ProfileAvatar';
import type { Address } from '../../lib/types';
import { useApiResource } from '../../lib/useApiResource';

export default function AccountScreen() {
  const { account, refreshAccount, signOut } = useSession();
  const colors = useColors();
  const [loading, setLoading] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [dialog, setDialog] = useState<'details' | 'photo' | 'password' | 'address' | null>(null), [notice, setNotice] = useState('');
  const address = useApiResource<Address>(account?.user.role === 'client' ? '/client/address' : null, 30000);
  const close = (message?: string) => { setDialog(null); if (message) setNotice(message); };
  useFocusEffect(useCallback(() => {
    let active = true;
    void refreshAccount().catch(e => { if (active) setError(e instanceof Error ? e.message : 'Unable to load your profile.'); });
    return () => { active = false; };
  }, [refreshAccount]));
  const reload = async () => { setLoading(true); setError(''); try { await refreshAccount(); } catch (e) { setError(e instanceof Error ? e.message : 'Unable to load your profile.'); } finally { setLoading(false); } };
  const logout = async () => { if (busy) return; setBusy(true); setError(''); try { await signOut(); } catch { setError('Unable to clear your saved sign-in. Please try again.'); } finally { setBusy(false); } };
  return <Page refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void reload()} tintColor={colors.primary} />}>
    <Brand subtitle="Your account" /><Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>Account details</Text>
    {(!!error || !!address.error) && <Message error>{error || address.error}</Message>}{!!notice && <Message>{notice}</Message>}
    {account && <ProfileAvatar user={account.user} />}
    {account && <View><DataRow label="Full name" value={account.user.full_name} /><DataRow label="Email" value={account.user.email} /><DataRow label="Mobile number" value={account.user.contact_number || 'Not provided'} /><DataRow label="Role" value={account.user.role === 'worker' ? 'Worker' : 'Client'} />
      {account.worker && <><DataRow label="Verification" value={account.worker.verification_status} /><DataRow label="Availability" value={account.worker.is_available ? 'Available' : 'Unavailable'} /><DataRow label="Base rate" value={pesos(account.worker.base_rate)} /><DataRow label="Service radius" value={`${account.worker.operating_radius_km} km`} /></>}
    </View>}
    <View accessibilityRole="list" accessibilityLabel="Account settings" style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 10, overflow: 'hidden', backgroundColor: colors.surface }}>
      {[
        { name: 'Account details', detail: 'Name and mobile number', action: 'Edit', label: 'Edit account details', disabled: !account?.profile_revision || loading, open: () => setDialog('details') },
        { name: 'Profile picture', detail: account?.user.avatar_url ? 'Picture uploaded' : 'Using your initials', action: 'Change', label: 'Manage profile picture', open: () => setDialog('photo') },
        { name: 'Password', detail: 'Change your sign-in password', action: 'Change', label: 'Change password', open: () => setDialog('password') },
        ...(account?.user.role === 'client' ? [{ name: 'Default service address', detail: address.data?.location ? [address.data.location.address_details, address.data.location.barangay].join(', ') : 'Add your booking address and location', action: 'Edit', label: 'Manage service address', disabled: address.loading || !!address.error || !address.data, open: () => setDialog('address') }] : []),
        ...(account?.user.role === 'worker' ? [
          { name: 'Services and documents', detail: 'Skills, rates and verification', action: 'Manage', label: 'Manage services and documents', open: () => router.push('/onboarding') },
          { name: 'Calendar', detail: 'Bookings and weekly working hours', action: 'Open', label: 'Open calendar', open: () => router.push('/calendar') },
          { name: 'Reviews', detail: 'Feedback from your Clients', action: 'Open', label: 'Open reviews', open: () => router.push('/reviews') },
        ] : []),
        { name: account?.user.role === 'worker' ? 'Earnings and payouts' : 'Online payments', detail: account?.user.role === 'worker' ? 'Client payments and receiving account' : 'Completed booking payments', action: 'Open', label: account?.user.role === 'worker' ? 'Earnings and payouts' : 'Online payments', open: () => router.push('/payments') },
        { name: 'Support and reports', detail: 'Report a booking issue and track its resolution', action: 'Open', label: 'Support and reports', open: () => router.push('/support') },
        { name: 'Device notifications', detail: 'Alerts on this Android device', action: 'Open', label: 'Device notification settings', open: () => router.push('/push-settings') },
      ].map(row => <View key={row.name} style={{ flexDirection: 'row', gap: 12, alignItems: 'center', padding: 12, borderBottomWidth: 1, borderColor: colors.border }}><View style={{ flex: 1, minWidth: 0, gap: 5 }}><Text style={[styles.label, { color: colors.text }]}>{row.name}</Text><Text style={[styles.small, { color: colors.muted }]}>{row.detail}</Text></View><View style={{ width: 90 }}><Button compact secondary title={row.action} accessibilityLabel={row.label} disabled={busy || row.disabled} onPress={row.open} /></View></View>)}
    </View>
    <Button title="Refresh account" secondary disabled={loading || busy} onPress={() => void reload()} /><Button title="Sign out" busy={busy} onPress={() => void logout()} />
    {dialog === 'details' && account && <ProfileDetailsDialog initial={account} onClose={close} />}{dialog === 'password' && <PasswordDialog onClose={close} />}
    {dialog === 'photo' && <PhotoDialog onClose={() => close()} />}{dialog === 'address' && address.data && <AddressDialog initial={address.data} onClose={close} onChanged={address.refresh} />}
  </Page>;
}

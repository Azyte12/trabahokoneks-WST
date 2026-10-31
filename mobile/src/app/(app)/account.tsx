import { useEffect, useState } from 'react';
import { RefreshControl, Text, View } from 'react-native';
import { Brand, Button, DataRow, Message, Page, styles } from '../../components/ui';
import { useSession } from '../../context/SessionContext';
import { useColors } from '../../context/ThemeContext';
import { pesos } from '../../lib/discovery';

export default function AccountScreen() {
  const { account, refreshAccount, signOut } = useSession();
  const colors = useColors();
  const [loading, setLoading] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('');
  useEffect(() => { void refreshAccount().catch(e => setError(e instanceof Error ? e.message : 'Unable to load your profile.')); }, [refreshAccount]);
  const reload = async () => { setLoading(true); setError(''); try { await refreshAccount(); } catch (e) { setError(e instanceof Error ? e.message : 'Unable to load your profile.'); } finally { setLoading(false); } };
  const logout = async () => { if (busy) return; setBusy(true); setError(''); try { await signOut(); } catch { setError('Unable to clear your saved sign-in. Please try again.'); } finally { setBusy(false); } };
  return <Page refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void reload()} tintColor={colors.primary} />}>
    <Brand subtitle="Your account" /><Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>Account details</Text>
    {!!error && <Message error>{error}</Message>}
    {account && <View><DataRow label="Full name" value={account.user.full_name} /><DataRow label="Email" value={account.user.email} /><DataRow label="Mobile number" value={account.user.contact_number || 'Not provided'} /><DataRow label="Role" value={account.user.role === 'worker' ? 'Worker' : 'Client'} />
      {account.worker && <><DataRow label="Verification" value={account.worker.verification_status} /><DataRow label="Availability" value={account.worker.is_available ? 'Available' : 'Unavailable'} /><DataRow label="Base rate" value={pesos(account.worker.base_rate)} /><DataRow label="Service radius" value={`${account.worker.operating_radius_km} km`} /></>}
    </View>}
    <Button title="Refresh account" secondary disabled={loading || busy} onPress={() => void reload()} /><Button title="Sign out" busy={busy} onPress={() => void logout()} />
  </Page>;
}

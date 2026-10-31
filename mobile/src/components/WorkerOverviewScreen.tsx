import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, RefreshControl, Switch, Text, View } from 'react-native';
import { useSession } from '../context/SessionContext';
import { useColors } from '../context/ThemeContext';
import { api } from '../lib/api';
import { pesos } from '../lib/discovery';
import type { Overview } from '../lib/types';
import { Brand, Button, DataRow, Message, Page, styles } from './ui';

export default function WorkerOverviewScreen() {
  const colors = useColors();
  const { refreshAccount } = useSession();
  const [data, setData] = useState<Overview | null>(null), [loading, setLoading] = useState(true), [saving, setSaving] = useState(false), [error, setError] = useState('');
  const load = useCallback(async (signal?: AbortSignal) => {
    try { const result = await api.request<Overview>('/portal/overview', { signal }); if (!signal?.aborted) setData(result); }
    catch (e) { if (!signal?.aborted) setError(e instanceof Error ? e.message : 'Unable to load your dashboard.'); }
    finally { if (!signal?.aborted) setLoading(false); }
  }, []);
  // Initial loading is already true; load updates state only after the API settles.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { const controller = new AbortController(); void load(controller.signal); return () => controller.abort(); }, [load]);
  const refresh = () => { setLoading(true); setError(''); void load(); };
  const availability = async (value: boolean) => {
    setSaving(true); setError('');
    try { await api.request('/worker/availability', { method: 'PATCH', body: { is_available: value } }); await load(); await refreshAccount(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Unable to update availability.'); } finally { setSaving(false); }
  };
  return <Page refreshControl={<RefreshControl refreshing={loading && !!data} onRefresh={refresh} tintColor={colors.primary} />}>
    <Brand subtitle="Worker workspace" /><Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>Your services</Text>
    <Button title="Refresh overview" secondary disabled={loading || saving} onPress={refresh} />
    {!!error && <Message error>{error}</Message>}{loading && !data && <ActivityIndicator size="large" color={colors.primary} />}
    {data && <><Text style={[styles.heading, { color: colors.text }]}>{data.name}</Text>
      {data.worker?.verification_status !== 'Verified' && <Message>Your profile is {data.worker?.verification_status || 'Pending'}. A complete service profile and approved identity document are required before you can accept bookings.</Message>}
      <View style={[styles.row, { paddingVertical: 14 }]}><Text style={[styles.label, { color: colors.text }]}>Accept new requests</Text><Switch accessibilityLabel="Accept new requests" value={!!data.worker?.is_available} disabled={saving || loading || data.worker?.verification_status !== 'Verified'} onValueChange={value => void availability(value)} trackColor={{ true: colors.primary, false: colors.border }} /></View>
      <View>{['Pending', 'Accepted', 'In Progress', 'Completed'].map(status => <DataRow key={status} label={status + ' requests'} value={data.counts[status] || 0} />)}
        <DataRow label="Client payments confirmed" value={pesos(data.confirmed_payments)} /><DataRow label="Unread notifications" value={data.unread_notifications} />
      </View>
    </>}
  </Page>;
}

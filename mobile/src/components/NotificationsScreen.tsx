import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, RefreshControl, Text, View } from 'react-native';
import { useMessaging } from '../context/MessagingContext';
import { useColors } from '../context/ThemeContext';
import { api } from '../lib/api';
import { messageDate, requestNumber } from '../lib/messaging';
import type { AccountNotification, NotificationPage } from '../lib/types';
import { useApiResource } from '../lib/useApiResource';
import { paymentRequestId } from '../lib/qr';
import { usePush } from '../context/PushContext';
import { Brand, Button, DataRow, Dialog, Message, Page, styles } from './ui';

export default function NotificationsScreen() {
  const colors = useColors();
  const { notificationId } = useLocalSearchParams<{ notificationId?: string | string[] }>();
  const target = paymentRequestId(notificationId);
  const { revision } = usePush();
  const { refreshUnread } = useMessaging();
  const [page, setPage] = useState(1), [selected, setSelected] = useState<AccountNotification | null>(null), [confirmAll, setConfirmAll] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const mutation = useRef(false);
  const resource = useApiResource<NotificationPage>(`/notifications?page=${page}`, 10000, revision);
  useEffect(() => {
    if (!target) return;
    const controller = new AbortController();
    void api.request<{ notification: AccountNotification }>(`/notifications/${target}`, { signal: controller.signal }).then(result => { if (!controller.signal.aborted) setSelected(result.notification); }).catch(e => { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Unable to open this alert.'); });
    return () => controller.abort();
  }, [target]);
  const data = resource.data;
  const current = selected ? data?.data.find(row => row.notification_id === selected.notification_id) || selected : null;
  const mark = async (notification?: AccountNotification) => {
    if (mutation.current) return;
    mutation.current = true; setBusy(true); setError('');
    try {
      await api.request(notification ? `/notifications/${notification.notification_id}/read` : '/notifications/read-all', { method: 'PATCH' });
      if (notification) setSelected(previous => previous?.notification_id === notification.notification_id ? { ...previous, is_read: true } : previous);
      setConfirmAll(false);
      await Promise.all([resource.refresh(), refreshUnread()]);
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to mark notifications as read.'); }
    finally { mutation.current = false; setBusy(false); }
  };
  const openRelated = (notification: AccountNotification) => {
    const id = requestNumber(notification.related_request_id);
    if (!id) return;
    setSelected(null);
    router.push({ pathname: notification.notification_type === 'message' ? '/messages' : '/requests', params: { requestId: String(id) } });
  };
  return <Page refreshControl={<RefreshControl refreshing={resource.loading && !!data} onRefresh={() => void resource.refresh()} tintColor={colors.primary} />}>
    <Brand subtitle="Account updates" /><Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>Notifications</Text>
    <Text accessibilityLiveRegion="polite" style={[styles.text, { color: colors.text }]}>{data?.unread_count || 0} unread notifications</Text>
    <View style={styles.wrap}><Button title="Refresh alerts" secondary disabled={resource.loading || busy} onPress={() => void resource.refresh()} /><Button title="Mark all as read" secondary disabled={busy || !data?.unread_count} onPress={() => setConfirmAll(true)} /></View>
    {(!!error || !!resource.error) && <Message error>{error || resource.error}</Message>}{resource.loading && !data && <ActivityIndicator color={colors.primary} />}
    {data && <><View accessibilityRole="list" accessibilityLabel="Account notifications" style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 10, overflow: 'hidden', backgroundColor: colors.surface }}>
      <View style={{ flexDirection: 'row', gap: 8, padding: 12, backgroundColor: colors.background }}><Text style={[styles.label, { flex: 1, color: colors.text }]}>Notification</Text><Text style={[styles.label, { width: 55, color: colors.text }]}>Status</Text><Text style={[styles.label, { width: 65, color: colors.text }]}>Details</Text></View>
      {data.data.map(row => <View key={row.notification_id} style={{ flexDirection: 'row', gap: 8, padding: 12, alignItems: 'center', borderTopWidth: 1, borderTopColor: colors.border }}>
        <View style={{ flex: 1, minWidth: 0, gap: 5 }}><Text style={[styles.label, { color: colors.text }]}>{row.title}</Text><Text numberOfLines={2} style={[styles.small, { color: colors.muted }]}>{row.message}</Text><Text style={[styles.small, { color: colors.muted }]}>{messageDate(row.created_at)}</Text></View>
        <Text style={[styles.small, { width: 55, color: row.is_read ? colors.muted : colors.primary }]}>{row.is_read ? 'Read' : 'Unread'}</Text><View style={{ width: 65 }}><Button title="View" accessibilityLabel={`View notification ${row.notification_id}`} compact secondary onPress={() => setSelected(row)} /></View>
      </View>)}
      {!data.data.length && <Text style={[styles.text, { padding: 18, color: colors.muted }]}>No notifications yet.</Text>}
    </View><View style={styles.row}><Button title="Previous" secondary disabled={resource.loading || busy || page <= 1} onPress={() => { setSelected(null); setPage(page - 1); }} /><Text style={[styles.small, { color: colors.text }]}>Page {data.current_page} of {data.last_page}</Text><Button title="Next" secondary disabled={resource.loading || busy || page >= data.last_page} onPress={() => { setSelected(null); setPage(page + 1); }} /></View></>}
    {current && <Dialog title={current.title} onClose={() => setSelected(null)} busy={busy}>
      {!!error && <Message error>{error}</Message>}<Text style={[styles.text, { color: colors.text }]}>{current.message}</Text><DataRow label="Received" value={messageDate(current.created_at)} /><DataRow label="Status" value={current.is_read ? 'Read' : 'Unread'} />
      {!current.is_read && <Button title="Mark notification read" busy={busy} onPress={() => void mark(current)} />}
      {requestNumber(current.related_request_id) !== null && <Button title={current.notification_type === 'message' ? 'Open conversation' : 'Open request'} secondary disabled={busy} onPress={() => openRelated(current)} />}
    </Dialog>}
    {confirmAll && <Dialog title="Mark all notifications read?" onClose={() => setConfirmAll(false)} busy={busy}>
      {!!error && <Message error>{error}</Message>}<Message>This marks all your unread notifications as read, including those on other pages.</Message><Button title="Confirm mark all read" busy={busy} onPress={() => void mark()} />
    </Dialog>}
  </Page>;
}

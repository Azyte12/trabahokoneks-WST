import { router, useLocalSearchParams } from 'expo-router';
import { useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, RefreshControl, Text, View } from 'react-native';
import { useMessaging } from '../context/MessagingContext';
import { useSession } from '../context/SessionContext';
import { useColors } from '../context/ThemeContext';
import { messageDate, requestNumber } from '../lib/messaging';
import type { Conversation, Page as Paginated } from '../lib/types';
import { useApiResource } from '../lib/useApiResource';
import MessageThread from './MessageThread';
import { Brand, Button, Message, Page, styles } from './ui';

export default function MessagesScreen() {
  const colors = useColors();
  const worker = useSession().account?.user.role === 'worker';
  const { outbox } = useMessaging();
  const drafts = useSyncExternalStore(outbox.subscribe, outbox.snapshot, outbox.snapshot);
  const revision = Object.values(drafts).reduce((total, entry) => total + entry.revision, 0);
  const [page, setPage] = useState(1);
  const params = useLocalSearchParams<{ requestId?: string }>();
  const selected = requestNumber(params.requestId);
  const resource = useApiResource<Paginated<Conversation>>(`/conversations?page=${page}`, 10000, revision);
  const data = resource.data;
  const changePage = (next: number) => { router.setParams({ requestId: undefined }); setPage(next); };
  return <Page refreshControl={<RefreshControl refreshing={resource.loading && !!data} onRefresh={() => void resource.refresh()} tintColor={colors.primary} />}>
    <Brand subtitle={worker ? 'Worker workspace' : 'Client workspace'} /><Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>Messages</Text>
    <Button title="Refresh inbox" secondary disabled={resource.loading} onPress={() => void resource.refresh()} />
    {!!resource.error && <Message error>{resource.error}</Message>}{resource.loading && !data && <ActivityIndicator color={colors.primary} />}
    {data && <><View accessibilityRole="list" accessibilityLabel="Booking conversations" style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 10, overflow: 'hidden', backgroundColor: colors.surface }}>
      <View style={{ flexDirection: 'row', gap: 8, padding: 12, backgroundColor: colors.background }}><Text style={[styles.label, { flex: 1, color: colors.text }]}>Conversation</Text><Text style={[styles.label, { width: 55, color: colors.text }]}>Unread</Text><Text style={[styles.label, { width: 65, color: colors.text }]}>Open</Text></View>
      {data.data.map(row => <View key={row.request_id} style={{ flexDirection: 'row', gap: 8, padding: 12, alignItems: 'center', borderTopWidth: 1, borderTopColor: colors.border }}>
        <View style={{ flex: 1, minWidth: 0, gap: 5 }}><Text style={[styles.label, { color: colors.text }]}>#{row.request_id} · {worker ? row.client_name : row.worker_name}</Text><Text numberOfLines={2} style={[styles.small, { color: colors.muted }]}>{row.job_description}</Text><Text numberOfLines={2} style={[styles.text, { color: colors.text }]}>{row.last_message || 'No messages yet'}</Text><Text style={[styles.small, { color: colors.muted }]}>{messageDate(row.last_activity_at)}</Text></View>
        <Text accessibilityLabel={`Request ${row.request_id}: ${row.unread_count} unread messages`} style={[styles.small, { width: 55, color: row.unread_count ? colors.primary : colors.muted, fontWeight: '700' }]}>{row.unread_count || '—'}</Text>
        <View style={{ width: 65 }}><Button title="Open" accessibilityLabel={`Open messages for request ${row.request_id}`} compact secondary onPress={() => router.setParams({ requestId: String(row.request_id) })} /></View>
      </View>)}
      {!data.data.length && <Text style={[styles.text, { padding: 18, color: colors.muted }]}>No bookings yet. Conversations appear after a service request is created.</Text>}
    </View><View style={styles.row}><Button title="Previous" secondary disabled={resource.loading || page <= 1} onPress={() => changePage(page - 1)} /><Text style={[styles.small, { color: colors.text }]}>Page {data.current_page} of {data.last_page}</Text><Button title="Next" secondary disabled={resource.loading || page >= data.last_page} onPress={() => changePage(page + 1)} /></View></>}
    {selected !== null && <MessageThread key={selected} requestId={selected} onRead={resource.refresh} onClose={() => router.setParams({ requestId: undefined })} />}
  </Page>;
}

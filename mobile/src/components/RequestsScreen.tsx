import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, RefreshControl, Text, View } from 'react-native';
import { useSession } from '../context/SessionContext';
import { useColors } from '../context/ThemeContext';
import { formatSchedule } from '../lib/requests';
import { requestNumber } from '../lib/messaging';
import type { Job, Page as Paginated } from '../lib/types';
import { useApiResource } from '../lib/useApiResource';
import RequestDialog from './RequestDialog';
import { Brand, Button, Message, Page, styles } from './ui';

export default function RequestsScreen() {
  const colors = useColors();
  const worker = useSession().account?.user.role === 'worker';
  const [page, setPage] = useState(1), [view, setView] = useState('requests');
  const selected = requestNumber(useLocalSearchParams<{ requestId?: string }>().requestId);
  const path = `${worker ? '/worker' : '/client'}/requests?page=${page}${worker && view !== 'all' ? '&view=' + view : ''}`;
  const resource = useApiResource<Paginated<Job>>(path);
  const data = resource.data;
  return <Page refreshControl={<RefreshControl refreshing={resource.loading && !!data} onRefresh={() => void resource.refresh()} tintColor={colors.primary} />}>
    <Brand subtitle={worker ? 'Worker workspace' : 'Client workspace'} /><Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>{worker ? 'Job requests' : 'My requests'}</Text>
    {worker && <View style={styles.wrap}>{[['requests', 'Incoming'], ['active', 'Active jobs'], ['all', 'All jobs']].map(([value, label]) => <Button key={value} title={label} secondary={view !== value} onPress={() => { setView(value); setPage(1); }} />)}</View>}
    <Button title="Refresh requests" secondary disabled={resource.loading} onPress={() => void resource.refresh()} />
    {!!resource.error && <Message error>{resource.error}</Message>}
    {resource.loading && !data && <ActivityIndicator size="large" color={colors.primary} />}
    {data && <><View accessibilityRole="list" accessibilityLabel="Service requests" style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 10, overflow: 'hidden', backgroundColor: colors.surface }}>
      <View style={{ flexDirection: 'row', gap: 8, padding: 12, backgroundColor: colors.background }}><Text style={[styles.label, { flex: 1, color: colors.text }]}>Request</Text><Text style={[styles.label, { width: 76, color: colors.text }]}>Status</Text><Text style={[styles.label, { width: 65, color: colors.text, textAlign: 'right' }]}>Details</Text></View>
      {data.data.map(job => <View key={job.request_id} accessibilityLabel={`Request #${job.request_id}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderTopWidth: 1, borderTopColor: colors.border }}>
        <View style={{ flex: 1, gap: 4, minWidth: 0 }}><Text style={[styles.label, { color: colors.text }]}>#{job.request_id} · {worker ? job.client_name : job.worker_name}</Text><Text style={[styles.small, { color: colors.muted }]}>{job.category_name}</Text><Text style={[styles.small, { color: colors.muted }]}>{formatSchedule(job.scheduled_date)}</Text></View>
        <View style={{ width: 76, gap: 4 }}><Text style={[styles.small, { color: colors.text, fontWeight: '600' }]}>{job.status}</Text><Text style={[styles.small, { color: colors.muted }]}>{job.quote_status === 'Accepted' ? 'Quote approved' : job.quote_status === 'Legacy' ? '' : job.quote_status}</Text></View>
        <View style={{ width: 65 }}><Button title="View" accessibilityLabel={`View request #${job.request_id}`} compact secondary onPress={() => router.setParams({ requestId: String(job.request_id) })} /></View>
      </View>)}
      {!data.data.length && <Text style={[styles.text, { padding: 18, color: colors.muted }]}>No requests found.</Text>}
    </View><Text style={[styles.small, { color: colors.muted }]}>{data.total} {data.total === 1 ? 'request' : 'requests'}</Text>
      <View style={styles.row}><Button title="Previous" secondary disabled={resource.loading || page <= 1} onPress={() => setPage(value => value - 1)} /><Text style={[styles.small, { color: colors.text }]}>Page {data.current_page} of {data.last_page}</Text><Button title="Next" secondary disabled={resource.loading || page >= data.last_page} onPress={() => setPage(value => value + 1)} /></View>
    </>}
    {selected !== null && <RequestDialog key={selected} requestId={selected} onClose={() => router.setParams({ requestId: undefined })} onChanged={() => resource.refresh()} />}
  </Page>;
}

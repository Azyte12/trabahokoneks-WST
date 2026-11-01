import { randomUUID } from 'expo-crypto';
import { router } from 'expo-router';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, RefreshControl, Switch, Text, View } from 'react-native';
import { useSession } from '../context/SessionContext';
import { useColors } from '../context/ThemeContext';
import { api } from '../lib/api';
import { pesos } from '../lib/discovery';
import { releaseDocument, uploadDocument } from '../lib/documents';
import { messageDate } from '../lib/messaging';
import { DocumentSubmission, workerPoint } from '../lib/onboarding';
import type { Onboarding, WorkerDocument } from '../lib/types';
import { useApiResource } from '../lib/useApiResource';
import DocumentUploadDialog from './DocumentUploadDialog';
import ServiceProfileDialog from './ServiceProfileDialog';
import { Brand, Button, DataRow, Dialog, Message, Page, styles } from './ui';

export default function WorkerOnboardingScreen() {
  const { account } = useSession();
  return account?.user.role === 'worker' ? <WorkerSetup /> : <Page><Message>Worker profile setup is available to Worker accounts.</Message><Button title="Back to account" onPress={() => router.replace('/account')} /></Page>;
}

function WorkerSetup() {
  const colors = useColors();
  const { refreshAccount } = useSession();
  const [submission] = useState(() => new DocumentSubmission(uploadDocument, releaseDocument, randomUUID));
  const upload = useSyncExternalStore(submission.subscribe, submission.snapshot, submission.snapshot);
  useEffect(() => { submission.activate(); return () => { void submission.dispose(); }; }, [submission]);
  const resource = useApiResource<Onboarding>('/worker/onboarding', 15000, upload.revision);
  const data = resource.data;
  const [editing, setEditing] = useState<Onboarding | null>(null), [uploading, setUploading] = useState(false), [selected, setSelected] = useState<WorkerDocument | null>(null);
  const [page, setPage] = useState(1), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const point = data ? workerPoint(data) : null;
  const pages = Math.max(1, Math.ceil((data?.documents.length || 0) / 10)), currentPage = Math.min(page, pages);
  const availability = async (value: boolean) => {
    if (busy) return; setBusy(true); setError('');
    try { await api.request('/worker/availability', { method: 'PATCH', body: { is_available: value } }); await Promise.all([resource.refresh(), refreshAccount()]); }
    catch (e) { setError(e instanceof Error ? e.message : 'Unable to update availability.'); } finally { setBusy(false); }
  };
  return <Page refreshControl={<RefreshControl refreshing={resource.loading && !!data} onRefresh={() => void resource.refresh()} tintColor={colors.primary} />}>
    <Brand subtitle="Worker workspace" /><Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>Service profile & documents</Text>
    <Button title="Back to workspace" secondary onPress={() => { if (router.canGoBack()) router.back(); else router.replace('/account'); }} />
    <Button title="Refresh service profile" secondary disabled={resource.loading || busy} onPress={() => void resource.refresh()} />
    {(!!error || !!resource.error) && <Message error>{error || resource.error}</Message>}{resource.loading && !data && <ActivityIndicator color={colors.primary} />}
    {data && <><View><DataRow label="Verification" value={data.worker.verification_status} /><DataRow label="Profile completeness" value={data.is_complete ? 'Complete' : 'Incomplete'} /><DataRow label="Identity document" value={data.has_approved_identity ? 'Approved' : 'Approval required'} />
      <DataRow label="Base rate" value={pesos(data.worker.base_rate)} /><DataRow label="Service radius" value={`${data.worker.operating_radius_km} km`} /><DataRow label="Experience" value={`${data.worker.years_experience || 0} years`} />
      <DataRow label="Services" value={data.categories.filter(category => data.skills.map(Number).includes(category.category_id)).map(category => category.category_name).join(', ') || 'Choose your services'} />
      <DataRow label="Service location" value={point ? `${point.latitude.toFixed(6)}, ${point.longitude.toFixed(6)}` : 'Not selected'} />
    </View><Text style={[styles.text, { color: colors.text }]}>{data.worker.bio || 'Complete your service profile and submit a Government ID for review.'}</Text>
      <View style={[styles.row, { paddingVertical: 8 }]}><Text style={[styles.label, { color: colors.text }]}>Accept new requests</Text><Switch accessibilityLabel="Accept new service requests" value={!!data.worker.is_available} disabled={busy || resource.loading || !data.is_complete || !data.has_approved_identity || data.worker.verification_status !== 'Verified'} trackColor={{ true: colors.primary, false: colors.border }} onValueChange={value => void availability(value)} /></View>
      <Button title="Edit services and location" disabled={resource.loading || busy} onPress={() => setEditing(data)} /><Button title="Submit document" secondary onPress={() => setUploading(true)} />
      <Text accessibilityRole="header" style={[styles.heading, { color: colors.text }]}>Submitted documents</Text><Text style={[styles.small, { color: colors.muted }]}>Review comments appear in Alerts.</Text>
      <View accessibilityRole="list" accessibilityLabel="Submitted documents" style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 10, overflow: 'hidden', backgroundColor: colors.surface }}>
        <View style={{ flexDirection: 'row', gap: 8, padding: 12, backgroundColor: colors.background }}><Text style={[styles.label, { color: colors.text, flex: 1 }]}>Document</Text><Text style={[styles.label, { color: colors.text, width: 65 }]}>Status</Text><Text style={[styles.label, { color: colors.text, width: 70 }]}>Details</Text></View>
        {data.documents.slice((currentPage - 1) * 10, currentPage * 10).map(document => <View key={document.document_id} style={{ flexDirection: 'row', gap: 8, alignItems: 'center', padding: 12, borderTopWidth: 1, borderTopColor: colors.border }}><View style={{ flex: 1, minWidth: 0, gap: 4 }}><Text style={[styles.label, { color: colors.text }]}>{document.document_type}</Text><Text style={[styles.small, { color: colors.muted }]}>{messageDate(document.created_at)}</Text></View><Text style={[styles.small, { color: colors.text, width: 65 }]}>{document.review_status}</Text><View style={{ width: 70 }}><Button title="Details" compact secondary accessibilityLabel={`Document ${document.document_id} details`} onPress={() => setSelected(document)} /></View></View>)}
        {!data.documents.length && <Text style={[styles.text, { padding: 18, color: colors.muted }]}>No documents submitted yet.</Text>}
      </View><View style={styles.row}><Button title="Previous" secondary disabled={currentPage <= 1} onPress={() => setPage(currentPage - 1)} /><Text style={[styles.small, { color: colors.text }]}>Page {currentPage} of {pages}</Text><Button title="Next" secondary disabled={currentPage >= pages} onPress={() => setPage(currentPage + 1)} /></View>
    </>}
    {editing && <ServiceProfileDialog initial={editing} reload={resource.refresh} onClose={() => setEditing(null)} />}
    {uploading && <DocumentUploadDialog submission={submission} onClose={() => setUploading(false)} />}
    {selected && <Dialog title="Document details" onClose={() => setSelected(null)}><DataRow label="Type" value={selected.document_type} /><DataRow label="Status" value={data?.documents.find(document => document.document_id === selected.document_id)?.review_status || selected.review_status} /><DataRow label="Submitted" value={messageDate(selected.created_at)} /><DataRow label="Reviewed" value={selected.reviewed_at ? messageDate(selected.reviewed_at) : 'Awaiting review'} /></Dialog>}
  </Page>;
}

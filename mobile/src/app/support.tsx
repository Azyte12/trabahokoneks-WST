import { useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { useColors } from '../context/ThemeContext';
import { api } from '../lib/api';
import { ApiError } from '../lib/client';
import { reportCategories, reportPayload } from '../lib/calendar';
import { messageDate } from '../lib/messaging';
import type { Page, SupportReport } from '../lib/types';
import { useApiResource } from '../lib/useApiResource';
import PaymentTable from '../components/PaymentTable';
import WorkspacePage from '../components/WorkspacePage';
import { Button, DataRow, Dialog, Input, Message, styles } from '../components/ui';

export default function SupportScreen() {
  const { requestId } = useLocalSearchParams<{ requestId?: string }>();
  const id = typeof requestId === 'string' && /^\d+$/.test(requestId) && Number.isSafeInteger(Number(requestId)) && Number(requestId) > 0 ? requestId : '';
  return <WorkspacePage title="Support and reports"><Reports key={id} initialRequest={id} /></WorkspacePage>;
}
function Reports({ initialRequest }: { initialRequest: string }) {
  const colors = useColors();
  const [page, setPage] = useState(1), [selected, setSelected] = useState<SupportReport | null>(null), [form, setForm] = useState(!!initialRequest);
  const [request, setRequest] = useState(initialRequest), [category, setCategory] = useState<string>('Service issue'), [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false), [uncertain, setUncertain] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const sending = useRef(false);
  const resource = useApiResource<Page<SupportReport>>(`/reports?page=${page}`, 15000);
  const submit = async () => {
    if (sending.current || uncertain) return;
    setError(''); let body;
    try { body = reportPayload(request, category, description); } catch (e) { setError(e instanceof Error ? e.message : 'Check your report.'); return; }
    sending.current = true; setBusy(true);
    try { const result = await api.request<{ message: string }>('/reports', { method: 'POST', body }); setNotice(result.message); setForm(false); setDescription(''); setPage(1); }
    catch (e) { if (!(e instanceof ApiError) || e.status === 0 || e.status >= 500) { setUncertain(true); setError('We could not confirm this report. Close the form and check your report history before submitting another report.'); } else setError(e.message); }
    finally { await resource.refresh(); sending.current = false; setBusy(false); }
  };
  return <>
    {!!resource.error && <Message error>{resource.error}</Message>}{!!notice && <Message>{notice}</Message>}
    <Button title="New support report" disabled={resource.loading || busy} onPress={() => { setRequest(''); setDescription(''); setCategory('Service issue'); setUncertain(false); setError(''); setForm(true); }} /><Button title="Refresh reports" secondary disabled={resource.loading || busy} onPress={() => void resource.refresh()} />
    <PaymentTable title="Your support reports" rows={(resource.data?.data || []).map(report => ({ key: report.report_id, label: `Report #${report.report_id}`, detail: `Request #${report.request_id} · ${report.report_category}`, status: report.report_status, accessibilityLabel: `Report ${report.report_id} details`, open: () => setSelected(report) }))} page={page} pages={resource.data?.last_page || 1} total={resource.data?.total || 0} loading={resource.loading} disabled={busy} onPage={setPage} />
    {form && <Dialog title="Report a booking issue" busy={busy} onClose={() => { setForm(false); void resource.refresh(); }}>
      <Message>Use the request number from My requests or Jobs. An Admin will review your report and notify you when its status changes.</Message>{!!error && <Message error>{error}</Message>}
      <Input label="Request number" value={request} onChangeText={setRequest} keyboardType="number-pad" editable={!busy && !uncertain} maxLength={16} />
      <View style={styles.wrap}>{reportCategories.map(value => <Button key={value} title={value} compact secondary={value !== category} disabled={busy || uncertain} onPress={() => setCategory(value)} />)}</View>
      <Input label="Report description" value={description} onChangeText={setDescription} editable={!busy && !uncertain} multiline maxLength={3000} style={{ minHeight: 130, textAlignVertical: 'top' }} /><Button title="Submit support report" busy={busy} disabled={uncertain} onPress={() => void submit()} />
    </Dialog>}
    {selected && <Dialog title={`Report #${selected.report_id}`} onClose={() => setSelected(null)}>
      {(() => { const report = resource.data?.data.find(item => item.report_id === selected.report_id) || selected; return <><DataRow label="Request" value={`#${report.request_id}`} /><DataRow label="Category" value={report.report_category} /><DataRow label="Status" value={report.report_status} /><DataRow label="Submitted" value={messageDate(report.created_at)} /><Text style={[styles.text, { color: colors.text }]}>{report.description}</Text><DataRow label="Admin decision" value={report.resolution_notes || 'Awaiting review'} />{report.resolved_at && <DataRow label="Reviewed" value={messageDate(report.resolved_at)} />}</>; })()}
    </Dialog>}
  </>;
}

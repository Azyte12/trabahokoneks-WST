import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useColors } from '../context/ThemeContext';
import { adjacentMonth, monthGrid, philippineDay, weekdays } from '../lib/calendar';
import { formatSchedule } from '../lib/requests';
import { foreground } from '../lib/theme';
import type { Calendar } from '../lib/types';
import { useApiResource } from '../lib/useApiResource';
import PaymentTable from '../components/PaymentTable';
import RequestDialog from '../components/RequestDialog';
import WorkingHoursDialog from '../components/WorkingHoursDialog';
import WorkspacePage from '../components/WorkspacePage';
import { Button, Message, styles } from '../components/ui';

export default function CalendarScreen() { return <WorkspacePage title="Calendar" workerOnly><CalendarContent /></WorkspacePage>; }
function CalendarContent() {
  const colors = useColors();
  const [month, setMonth] = useState(() => philippineDay(new Date()).slice(0, 7)), [day, setDay] = useState(() => philippineDay(new Date()));
  const [page, setPage] = useState(1), [editing, setEditing] = useState<Calendar | null>(null), [request, setRequest] = useState<number | null>(null), [notice, setNotice] = useState('');
  const resource = useApiResource<Calendar>(`/worker/calendar?month=${month}`, 30000);
  const jobs = resource.data?.jobs.filter(job => philippineDay(job.scheduled_date) === day) || [];
  const pages = Math.max(1, Math.ceil(jobs.length / 10)), currentPage = Math.min(page, pages);
  const changeMonth = (offset: number) => { const next = adjacentMonth(month, offset); setMonth(next); setDay(next + '-01'); setPage(1); };
  return <>
    {!!resource.error && <Message error>{resource.error}</Message>}{!!notice && <Message>{notice}</Message>}
    <View style={styles.wrap}><Button title="Previous month" compact secondary onPress={() => changeMonth(-1)} /><Button title="Next month" compact secondary onPress={() => changeMonth(1)} /></View>
    <Text accessibilityRole="header" style={[styles.heading, { color: colors.text }]}>{new Date(month + '-01T12:00:00Z').toLocaleDateString('en-PH', { month: 'long', year: 'numeric', timeZone: 'Asia/Manila' })}</Text>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>{weekdays.map(label => <Text key={label} style={[styles.small, { width: '14.285%', textAlign: 'center', color: colors.muted, paddingVertical: 8 }]}>{label.slice(0, 3)}</Text>)}{monthGrid(month).map((date, index) => <View key={date || 'blank-' + index} style={{ width: '14.285%', padding: 2 }}>{date && <Pressable accessibilityRole="button" accessibilityLabel={`Select ${date}`} accessibilityState={{ selected: day === date }} onPress={() => { setDay(date); setPage(1); }} style={{ borderWidth: 1, borderColor: colors.border, backgroundColor: day === date ? colors.primary : colors.surface, minHeight: 46, borderRadius: 8, alignItems: 'center', justifyContent: 'center', gap: 2 }}><Text style={{ color: day === date ? foreground(colors.primary) : colors.text }}>{Number(date.slice(-2))}</Text>{resource.data?.jobs.some(job => philippineDay(job.scheduled_date) === date) && <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: day === date ? foreground(colors.primary) : colors.primary }} />}</Pressable>}</View>)}</View>
    <Text style={[styles.label, { color: colors.text }]}>{day} · Philippine time</Text>
    <Button title="Refresh calendar" secondary disabled={resource.loading} onPress={() => void resource.refresh()} /><Button title="Edit working hours" disabled={resource.loading || !!resource.error || !resource.data} onPress={() => { if (resource.data) setEditing(resource.data); }} />
    <PaymentTable title="Calendar appointments" rows={jobs.slice((currentPage - 1) * 10, currentPage * 10).map(job => ({ key: job.request_id, label: `Request #${job.request_id}`, detail: `${job.client_name} · ${formatSchedule(job.scheduled_date)}`, status: job.status, accessibilityLabel: `Calendar request ${job.request_id}`, open: () => setRequest(job.request_id) }))} page={currentPage} pages={pages} total={jobs.length} loading={resource.loading} disabled={false} onPage={setPage} />
    {editing && <WorkingHoursDialog initial={editing} onChanged={resource.refresh} onClose={message => { setEditing(null); if (message) setNotice(message); }} />}
    {request !== null && <RequestDialog requestId={request} onClose={() => setRequest(null)} onChanged={async () => { await resource.refresh(); }} />}
  </>;
}

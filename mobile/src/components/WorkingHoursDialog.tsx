import { useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { useColors } from '../context/ThemeContext';
import { api } from '../lib/api';
import { ApiError } from '../lib/client';
import { weekdays, workingHours } from '../lib/calendar';
import type { Calendar, WorkingHours } from '../lib/types';
import TimeField from './TimeField';
import { Button, Dialog, Message, styles } from './ui';

export default function WorkingHoursDialog({ initial, onClose, onChanged }: { initial: Calendar; onClose(message?: string): void; onChanged(): Promise<unknown> }) {
  const colors = useColors();
  const [slots, setSlots] = useState(() => workingHours(initial.availability)), [revision] = useState(initial.availability_revision);
  const [editing, setEditing] = useState<{ index: number | null; slot: WorkingHours } | null>(null), [busy, setBusy] = useState(false), [conflict, setConflict] = useState(false), [confirmEmpty, setConfirmEmpty] = useState(false), [error, setError] = useState('');
  const sending = useRef(false);
  const saveSlot = () => {
    if (!editing) return;
    const next = editing.index === null ? [...slots, editing.slot] : slots.map((slot, index) => index === editing.index ? editing.slot : slot);
    try { setSlots(workingHours(next)); setEditing(null); setError(''); } catch (e) { setError(e instanceof Error ? e.message : 'Check these hours.'); }
  };
  const save = async () => {
    if (sending.current || conflict || editing) return;
    setError('');
    let availability;
    try { availability = workingHours(slots); } catch (e) { setError(e instanceof Error ? e.message : 'Check your working hours.'); return; }
    if (!availability.length && !confirmEmpty) { setConfirmEmpty(true); return; }
    sending.current = true; setBusy(true);
    try { await api.request('/worker/schedule', { method: 'PUT', body: { availability, expected_revision: revision } }); await onChanged(); onClose('Working hours saved. Existing bookings remain scheduled.'); }
    catch (e) { if (e instanceof ApiError && e.status === 409) setConflict(true); setError(e instanceof Error ? e.message : 'Unable to confirm the saved hours. Reopen the latest schedule before retrying.'); }
    finally { sending.current = false; setBusy(false); }
  };
  return <Dialog title="Weekly working hours" busy={busy} onClose={() => onClose()}>
    <Message>Hours use Philippine time. Existing bookings stay scheduled when you change hours. With no working hours set, Clients may request any time while you are available.</Message>
    {!!error && <Message error>{error}</Message>}{conflict && <Message>Close and reopen the latest schedule before editing again.</Message>}
    {editing ? <>
      <Text style={[styles.label, { color: colors.text }]}>Day</Text><View style={styles.wrap}>{weekdays.map((day, index) => <Button key={day} title={day} compact secondary={editing.slot.day_of_week !== index} onPress={() => setEditing({ ...editing, slot: { ...editing.slot, day_of_week: index } })} />)}</View>
      <TimeField label="Start time" value={editing.slot.start_time} disabled={busy} onChange={start_time => setEditing({ ...editing, slot: { ...editing.slot, start_time } })} /><TimeField label="End time" value={editing.slot.end_time} disabled={busy} onChange={end_time => setEditing({ ...editing, slot: { ...editing.slot, end_time } })} />
      <Button title="Keep interval" onPress={saveSlot} /><Button title="Discard interval changes" secondary onPress={() => { setEditing(null); setError(''); }} />
    </> : <>
      <View style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 10, overflow: 'hidden' }}>
        {slots.map((slot, index) => <View key={index} style={{ padding: 12, gap: 10, borderBottomWidth: 1, borderColor: colors.border }}><Text style={[styles.label, { color: colors.text }]}>{weekdays[slot.day_of_week]} · {slot.start_time}–{slot.end_time}</Text><View style={styles.wrap}><Button title="Edit" compact secondary accessibilityLabel={`Edit interval ${index + 1}`} disabled={busy || conflict} onPress={() => setEditing({ index, slot: { ...slot } })} /><Button title="Remove" compact secondary accessibilityLabel={`Remove interval ${index + 1}`} disabled={busy || conflict} onPress={() => { setSlots(slots.filter((_, i) => i !== index)); setConfirmEmpty(false); }} /></View></View>)}
        {!slots.length && <Text style={[styles.text, { padding: 14, color: colors.muted }]}>No weekly hours set.</Text>}
      </View>
      <Button title="Add working interval" secondary disabled={busy || conflict || slots.length >= 21} onPress={() => { setConfirmEmpty(false); setEditing({ index: null, slot: { day_of_week: 1, start_time: '08:00', end_time: '17:00' } }); }} />
      {confirmEmpty && <Message>No working-hour restrictions will apply. Clients may request any time while you are available. Confirm this change?</Message>}
      <Button title={confirmEmpty ? 'Confirm unrestricted hours' : 'Save working hours'} busy={busy} disabled={conflict} onPress={() => void save()} />
    </>}
  </Dialog>;
}

import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { useColors } from '../context/ThemeContext';
import { api } from '../lib/api';
import { ApiError } from '../lib/client';
import { pesos } from '../lib/discovery';
import { bookingPayload, scheduleParts } from '../lib/requests';
import type { Worker } from '../lib/types';
import SchedulePicker from './SchedulePicker';
import { Button, Dialog, Input, Message, styles } from './ui';

export default function BookingDialog({ worker, onClose }: { worker: Worker; onClose(): void }) {
  const colors = useColors();
  const [category, setCategory] = useState(worker.skills[0]?.category_id || 0);
  const [address, setAddress] = useState(''), [description, setDescription] = useState('');
  const [schedule, setSchedule] = useState(() => scheduleParts(new Date(Date.now() + 86400000)));
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [created, setCreated] = useState<number | null>(null), [uncertain, setUncertain] = useState(false);
  const sending = useRef(false), addressEdited = useRef(false);
  useEffect(() => {
    const controller = new AbortController();
    void api.request<{ location: { address_details: string; barangay: string; municipality: string; province: string } | null }>('/client/address', { signal: controller.signal }).then(({ location }) => {
      if (!controller.signal.aborted && !addressEdited.current && location) setAddress([location.address_details, location.barangay, location.municipality, location.province].filter(Boolean).join(', ').slice(0, 255));
    }).catch(() => { /* A saved address is optional; manual entry remains available. */ });
    return () => controller.abort();
  }, []);
  const submit = async () => {
    if (sending.current || created || uncertain) return;
    setError('');
    let body;
    try { body = bookingPayload(worker, category, address, description, schedule.date, schedule.time); }
    catch (e) { setError(e instanceof Error ? e.message : 'Check your booking details.'); return; }
    sending.current = true; setBusy(true);
    try {
      const response = await api.request<{ request_id: number }>('/client/requests', { method: 'POST', body });
      setCreated(response.request_id);
    } catch (e) {
      if (!(e instanceof ApiError) || e.status === 0 || e.status >= 500) { setUncertain(true); setError('We could not confirm whether your request was saved. Check My requests before sending another booking.'); }
      else setError(e.message);
    } finally { sending.current = false; setBusy(false); }
  };
  const viewRequests = () => { onClose(); router.push('/requests'); };
  return <Dialog title={`Book ${worker.full_name}`} onClose={onClose} busy={busy}>
    {created ? <><Message>Request #{created} was sent. The Worker will respond and provide a quote.</Message><Button title="View my requests" onPress={viewRequests} /></> : <>
      {!!error && <Message error>{error}</Message>}
      <Text style={[styles.text, { color: colors.muted }]}>Base rate: {pesos(worker.base_rate)}. Review and approve the Worker’s quote before work starts.</Text>
      <Text style={[styles.label, { color: colors.text }]}>Choose a service</Text><View style={styles.wrap}>{worker.skills.map(skill => <Button key={skill.category_id} title={skill.category_name} secondary={category !== skill.category_id} disabled={busy || uncertain} onPress={() => setCategory(skill.category_id)} />)}</View>
      <Input label="Service address" value={address} onChangeText={value => { addressEdited.current = true; setAddress(value); }} editable={!busy && !uncertain} maxLength={255} autoComplete="street-address" />
      <SchedulePicker date={schedule.date} time={schedule.time} disabled={busy || uncertain} onChange={(date, time) => setSchedule({ date, time })} />
      <Input label="Job description" value={description} onChangeText={setDescription} editable={!busy && !uncertain} multiline maxLength={3000} style={{ minHeight: 110, textAlignVertical: 'top' }} />
      <Button title="Send request" busy={busy} disabled={uncertain} onPress={() => void submit()} />
      {uncertain && <Button title="Check my requests" secondary onPress={viewRequests} />}
    </>}
  </Dialog>;
}

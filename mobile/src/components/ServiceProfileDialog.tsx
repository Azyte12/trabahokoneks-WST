import { useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { useColors } from '../context/ThemeContext';
import { useSession } from '../context/SessionContext';
import { api } from '../lib/api';
import { ApiError } from '../lib/client';
import { serviceDraft, servicePayload } from '../lib/onboarding';
import type { Onboarding } from '../lib/types';
import LocationDialog from './LocationDialog';
import { Button, Dialog, Input, Message, styles } from './ui';

export default function ServiceProfileDialog({ initial, reload, onClose }: { initial: Onboarding; reload(): Promise<Onboarding | undefined>; onClose(): void }) {
  const colors = useColors();
  const { refreshAccount } = useSession();
  const [draft, setDraft] = useState(() => serviceDraft(initial)), [categories, setCategories] = useState(initial.categories);
  const [busy, setBusy] = useState(false), [location, setLocation] = useState(false), [conflict, setConflict] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const inFlight = useRef(false);
  const save = async () => {
    if (inFlight.current || conflict) return;
    setError(''); setNotice('');
    let body;
    try { body = servicePayload(draft, categories); } catch (e) { setError(e instanceof Error ? e.message : 'Check your service details.'); return; }
    inFlight.current = true; setBusy(true);
    try { const response = await api.request<{ message: string }>('/worker/onboarding', { method: 'PUT', body }); setNotice(response.message); const latest = await reload(); if (latest) { setDraft(serviceDraft(latest)); setCategories(latest.categories); } await refreshAccount(); }
    catch (e) { if (e instanceof ApiError && e.status === 409) setConflict(true); setError(e instanceof Error ? e.message : 'Unable to confirm the saved profile.'); }
    finally { inFlight.current = false; setBusy(false); }
  };
  const discard = async () => {
    if (inFlight.current) return;
    inFlight.current = true; setBusy(true); setError('');
    try { const latest = await reload(); if (!latest) throw new Error('Unable to reload. Check your connection and try again.'); setDraft(serviceDraft(latest)); setCategories(latest.categories); setConflict(false); setNotice('Latest profile loaded.'); }
    catch (e) { setError(e instanceof Error ? e.message : 'Unable to reload.'); } finally { inFlight.current = false; setBusy(false); }
  };
  return <><Dialog title="Edit service profile" onClose={onClose} busy={busy}>
    <Message>Changed service details return your profile to Pending and turn availability off until Admin verification.</Message>
    {!!error && <Message error>{error}</Message>}{!!notice && <Message>{notice}</Message>}
    <Input label="About your services" value={draft.bio} editable={!busy} multiline maxLength={2000} onChangeText={bio => setDraft({ ...draft, bio })} style={{ minHeight: 95, textAlignVertical: 'top' }} />
    <Input label="Base rate (PHP)" value={draft.base_rate} editable={!busy} keyboardType="decimal-pad" maxLength={12} onChangeText={base_rate => setDraft({ ...draft, base_rate })} />
    <Input label="Service radius (km)" value={draft.operating_radius_km} editable={!busy} keyboardType="decimal-pad" maxLength={6} onChangeText={operating_radius_km => setDraft({ ...draft, operating_radius_km })} />
    <Input label="Years of experience" value={draft.years_experience} editable={!busy} keyboardType="number-pad" maxLength={2} onChangeText={years_experience => setDraft({ ...draft, years_experience })} />
    <Text style={[styles.label, { color: colors.text }]}>Services offered</Text><View style={styles.wrap}>{categories.map(category => <Button key={category.category_id} title={category.category_name} secondary={!draft.skills.includes(category.category_id)} disabled={busy} onPress={() => setDraft({ ...draft, skills: draft.skills.includes(category.category_id) ? draft.skills.filter(id => id !== category.category_id) : [...draft.skills, category.category_id] })} />)}</View>
    <Text style={[styles.small, { color: colors.muted }]}>{draft.point ? `Service location: ${draft.point.latitude.toFixed(6)}, ${draft.point.longitude.toFixed(6)}` : 'Choose where you offer your services.'}</Text>
    <Button title="Choose location on map" secondary disabled={busy} onPress={() => setLocation(true)} />
    <Button title="Discard edits and reload" secondary disabled={busy} onPress={() => void discard()} />
    <Button title="Save service profile" disabled={conflict} busy={busy} onPress={() => void save()} />
  </Dialog>{location && <LocationDialog initial={draft.point} onClose={() => setLocation(false)} onConfirm={point => { setDraft({ ...draft, point }); setLocation(false); }} />}</>;
}

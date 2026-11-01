import { useRef, useState } from 'react';
import { Text } from 'react-native';
import { useSession } from '../context/SessionContext';
import { useColors } from '../context/ThemeContext';
import { api } from '../lib/api';
import { ApiError } from '../lib/client';
import { addressDraft, addressPayload, passwordPayload, profilePayload } from '../lib/settings';
import type { Account, Address } from '../lib/types';
import LocationDialog from './LocationDialog';
import { Button, Dialog, Input, Message, styles } from './ui';

type Close = (message?: string) => void;
export function ProfileDetailsDialog({ initial, onClose }: { initial: Account; onClose: Close }) {
  const { refreshAccount } = useSession();
  const [snapshot] = useState(initial), [name, setName] = useState(initial.user.full_name), [number, setNumber] = useState(initial.user.contact_number || '');
  const [busy, setBusy] = useState(false), [conflict, setConflict] = useState(false), [error, setError] = useState('');
  const sending = useRef(false);
  const save = async () => {
    if (sending.current || conflict) return;
    setError('');
    let body;
    try { body = profilePayload(snapshot, name, number); } catch (e) { setError(e instanceof Error ? e.message : 'Check your details.'); return; }
    sending.current = true; setBusy(true);
    try { await api.request('/account/profile', { method: 'PATCH', body }); await refreshAccount(); onClose('Account details updated.'); }
    catch (e) { if (e instanceof ApiError && e.status === 409) setConflict(true); setError(e instanceof Error ? e.message : 'Unable to confirm the saved account. Refresh your account before retrying.'); }
    finally { sending.current = false; setBusy(false); }
  };
  return <Dialog title="Edit account details" busy={busy} onClose={() => onClose()}>
    {initial.user.role === 'worker' && <Message>Changing your name requires another Admin review and turns off new bookings. Use service profile setup to change skills, rates or location.</Message>}
    {!!error && <Message error>{error}</Message>}{conflict && <Message>Close this form and refresh your account before editing again.</Message>}
    <Input label="Full name" value={name} onChangeText={setName} editable={!busy && !conflict} maxLength={150} autoCapitalize="words" />
    <Input label="Mobile number" value={number} onChangeText={setNumber} editable={!busy && !conflict} maxLength={20} keyboardType="phone-pad" />
    <Button title="Save account details" busy={busy} disabled={conflict} onPress={() => void save()} />
  </Dialog>;
}

export function PasswordDialog({ onClose }: { onClose: Close }) {
  const { signOut } = useSession();
  const [current, setCurrent] = useState(''), [password, setPassword] = useState(''), [confirmation, setConfirmation] = useState('');
  const [changed, setChanged] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const sending = useRef(false);
  const save = async () => {
    if (sending.current) return;
    setError('');
    let body;
    try { if (!changed) body = passwordPayload(current, password, confirmation); } catch (e) { setError(e instanceof Error ? e.message : 'Check your passwords.'); return; }
    sending.current = true; setBusy(true);
    try {
      if (!changed) { await api.request('/account/password', { method: 'POST', body }); setChanged(true); setCurrent(''); setPassword(''); setConfirmation(''); }
      await signOut('Password changed. Sign in with your new password.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to confirm this change. Try signing in with your new password if your session has ended.'); }
    finally { sending.current = false; setBusy(false); }
  };
  return <Dialog title="Change password" busy={busy} onClose={() => onClose()}>
    <Message>Changing your password signs this app and your other sessions out. Sign in again with your new password.</Message>{!!error && <Message error>{error}</Message>}
    {changed ? <Message>Your password was changed. Finish signing out on this device.</Message> : <>
      <Input label="Current password" value={current} onChangeText={setCurrent} editable={!busy} secureTextEntry autoCapitalize="none" maxLength={255} />
      <Input label="New password" value={password} onChangeText={setPassword} editable={!busy} secureTextEntry autoCapitalize="none" maxLength={255} />
      <Input label="Confirm new password" value={confirmation} onChangeText={setConfirmation} editable={!busy} secureTextEntry autoCapitalize="none" maxLength={255} />
    </>}
    <Button title={changed ? 'Finish signing out' : 'Save new password'} busy={busy} onPress={() => void save()} />
  </Dialog>;
}

export function AddressDialog({ initial, onClose, onChanged }: { initial: Address; onClose: Close; onChanged(): Promise<unknown> }) {
  const colors = useColors();
  const [draft, setDraft] = useState(() => addressDraft(initial)), [location, setLocation] = useState(false), [busy, setBusy] = useState(false), [conflict, setConflict] = useState(false), [error, setError] = useState('');
  const sending = useRef(false);
  const save = async () => {
    if (sending.current || conflict) return;
    setError('');
    let body;
    try { body = addressPayload(draft); } catch (e) { setError(e instanceof Error ? e.message : 'Check your address.'); return; }
    sending.current = true; setBusy(true);
    try { await api.request('/client/address', { method: 'PUT', body }); await onChanged(); onClose('Default service address saved.'); }
    catch (e) { if (e instanceof ApiError && e.status === 409) setConflict(true); setError(e instanceof Error ? e.message : 'Unable to confirm the saved address. Refresh before trying again.'); }
    finally { sending.current = false; setBusy(false); }
  };
  return <><Dialog title="Default service address" busy={busy} onClose={() => onClose()}>
    {!!error && <Message error>{error}</Message>}{conflict && <Message>Close and reopen the latest address before editing again.</Message>}
    {(['address_details', 'barangay', 'municipality', 'province'] as const).map((key, index) => <Input key={key} label={['Street or address details', 'Barangay', 'Municipality', 'Province'][index]} value={draft[key]} onChangeText={value => setDraft({ ...draft, [key]: value })} editable={!busy && !conflict} maxLength={index ? 100 : 255} />)}
    <Text style={[styles.text, { color: colors.muted }]}>{draft.point ? `Location: ${draft.point.latitude.toFixed(6)}, ${draft.point.longitude.toFixed(6)}` : 'Choose where you need the service.'}</Text>
    <Button title="Choose address on map" secondary disabled={busy || conflict} onPress={() => setLocation(true)} /><Button title="Save service address" busy={busy} disabled={conflict} onPress={() => void save()} />
  </Dialog>{location && <LocationDialog initial={draft.point} title="Choose service address" description="Tap where you need the service. Nearby Worker rankings use this location." onClose={() => setLocation(false)} onConfirm={point => { setDraft({ ...draft, point }); setLocation(false); }} />}</>;
}

import { useEffect, useRef, useState } from 'react';
import { ApiError } from '../lib/client';
import { api } from '../lib/api';
import { receivingDraft, receivingPayload } from '../lib/payments';
import type { ReceivingAccount } from '../lib/types';
import { Button, Dialog, Input, Message } from './ui';

export default function ReceivingAccountDialog({ account, fullName, onClose, onChanged }: { account: ReceivingAccount | null; fullName: string; onClose(): void; onChanged(): Promise<unknown> }) {
  const [draft, setDraft] = useState(() => receivingDraft(account, fullName));
  const [busy, setBusy] = useState(false), [conflict, setConflict] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const sending = useRef(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const save = async () => {
    if (sending.current || conflict) return;
    setError(''); setNotice('');
    let body;
    try { body = receivingPayload(draft); } catch (e) { setError(e instanceof Error ? e.message : 'Check your receiving details.'); return; }
    sending.current = true; setBusy(true);
    try {
      const result = await api.request<{ account: ReceivingAccount; message: string }>('/worker/payout-account', { method: 'PUT', body });
      if (mounted.current) { setDraft(receivingDraft(result.account, fullName)); setNotice(result.message); await onChanged(); }
    } catch (e) { if (mounted.current) { if (e instanceof ApiError && e.status === 409) setConflict(true); setError(e instanceof Error ? e.message : 'Unable to confirm this change. Close the form and refresh your account before retrying.'); } }
    finally { if (mounted.current) { setDraft(previous => ({ ...previous, current_password: '' })); setBusy(false); } sending.current = false; }
  };
  return <Dialog title="GCash receiving account" onClose={onClose} busy={busy}>
    <Message>Use your own registered GCash account. An Admin reviews these details before payouts can be requested. Changes require another review. Test transfers move no real money.</Message>
    {!!error && <Message error>{error}</Message>}{!!notice && <Message>{notice}</Message>}
    {conflict && <Message>Close this form and reopen the latest receiving details before making changes.</Message>}
    <Input label="GCash account name" value={draft.account_name} editable={!busy && !conflict} maxLength={150} onChangeText={account_name => setDraft({ ...draft, account_name })} autoCapitalize="words" />
    <Input label="GCash mobile number" value={draft.account_number} editable={!busy && !conflict} maxLength={15} keyboardType="phone-pad" onChangeText={account_number => setDraft({ ...draft, account_number })} />
    <Input label="Street or barangay" value={draft.street_line_1} editable={!busy && !conflict} maxLength={255} onChangeText={street_line_1 => setDraft({ ...draft, street_line_1 })} />
    <Input label="City or municipality" value={draft.city} editable={!busy && !conflict} maxLength={100} onChangeText={city => setDraft({ ...draft, city })} />
    <Input label="Current password" value={draft.current_password} editable={!busy && !conflict} secureTextEntry autoCapitalize="none" maxLength={255} onChangeText={current_password => setDraft({ ...draft, current_password })} />
    <Button title="Save receiving account" busy={busy} disabled={conflict} onPress={() => void save()} />
  </Dialog>;
}

import { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { useSession } from '../context/SessionContext';
import { useColors } from '../context/ThemeContext';
import { api } from '../lib/api';
import { pesos } from '../lib/discovery';
import { messageDate } from '../lib/messaging';
import { canRequestPayout } from '../lib/payments';
import type { Earning, Page as ApiPage, Payout, PayoutPage, ReceivingAccount } from '../lib/types';
import { useApiResource } from '../lib/useApiResource';
import PaymentTable from './PaymentTable';
import ReceivingAccountDialog from './ReceivingAccountDialog';
import PaymentQrDialog from './PaymentQrDialog';
import { Button, DataRow, Dialog, Message, styles } from './ui';

export default function WorkerPaymentsScreen() {
  const colors = useColors();
  const { account } = useSession();
  const [page, setPage] = useState(1), [section, setSection] = useState<'earnings' | 'payouts'>('earnings'), [editing, setEditing] = useState(false);
  const [selected, setSelected] = useState<Earning | null>(null), [intent, setIntent] = useState<ReceivingAccount | null>(null);
  const [qr, setQr] = useState<number | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const sending = useRef(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const receiving = useApiResource<{ account: ReceivingAccount | null }>('/worker/payout-account', 30000);
  const resource = useApiResource<ApiPage<Earning>>(section === 'earnings' ? `/worker/payments?per_page=10&page=${page}` : null, 30000);
  const row = selected ? resource.data?.data.find(item => item.request_id === selected.request_id) || selected : null;
  const requestPayout = async () => {
    if (sending.current || !row?.payment_id || !intent) return;
    sending.current = true; setBusy(true); setError(''); setNotice('');
    try {
      const result = await api.request<{ message: string }>(`/worker/payments/${row.payment_id}/payout`, { method: 'POST', body: { expected_account_revision: intent.revision } });
      if (mounted.current) setNotice(result.message);
    } catch (e) { if (mounted.current) setError(e instanceof Error ? e.message : 'Unable to confirm the payout request. Refresh your records before trying again.'); }
    finally { if (mounted.current) { setIntent(null); await Promise.all([resource.refresh(), receiving.refresh()]); setBusy(false); } sending.current = false; }
  };
  return <>
    <Text accessibilityRole="header" style={[styles.heading, { color: colors.text }]}>Earnings & payouts</Text><Message>Client payment and Worker receipt are separate. Payouts use Xendit test mode; no real money moves.</Message>
    {!!receiving.error && <Message error>{receiving.error}</Message>}
    <View><DataRow label="GCash account" value={receiving.data?.account?.account_name || 'Not registered'} /><DataRow label="Mobile number" value={receiving.data?.account?.masked_number || 'Not registered'} /><DataRow label="Account review" value={receiving.data?.account?.verification_status || 'Not submitted'} /></View>
    {!!receiving.data?.account?.review_notes && <Message>{receiving.data.account.review_notes}</Message>}
    <Button title={receiving.data?.account ? 'Edit receiving account' : 'Add receiving account'} secondary disabled={busy || receiving.loading || !!receiving.error || !receiving.data} onPress={() => setEditing(true)} />
    <View style={styles.wrap}><Button title="Client payments" secondary={section !== 'earnings'} disabled={busy} onPress={() => setSection('earnings')} /><Button title="Payout history" secondary={section !== 'payouts'} disabled={busy} onPress={() => setSection('payouts')} /></View>
    {section === 'earnings' ? <>
      {(!!error || !!resource.error) && !selected && <Message error>{error || resource.error}</Message>}{!!notice && !selected && <Message>{notice}</Message>}
      <Button title="Refresh earnings" secondary disabled={busy || resource.loading} onPress={() => void Promise.all([resource.refresh(), receiving.refresh()])} />
      <PaymentTable title="Worker client payments" rows={(resource.data?.data || []).map(item => ({ key: item.request_id, label: `Request #${item.request_id}`, detail: `${pesos(item.amount ?? item.quoted_base_rate)} · ${item.request_status}`, status: item.payment_status || 'Pending', accessibilityLabel: `Earnings for request ${item.request_id}`, open: () => { setSelected(item); setIntent(null); setError(''); setNotice(''); } }))} page={page} pages={resource.data?.last_page || 1} total={resource.data?.total || 0} loading={resource.loading} disabled={busy} onPage={setPage} />
    </> : <PayoutHistory />}
    {editing && <ReceivingAccountDialog account={receiving.data?.account || null} fullName={account?.user.full_name || ''} onClose={() => setEditing(false)} onChanged={receiving.refresh} />}
    {row && <Dialog title={`Earnings for request #${row.request_id}`} busy={busy} onClose={() => { setSelected(null); setIntent(null); setError(''); setNotice(''); }}>
      {(!!error || !!resource.error) && <Message error>{error || resource.error}</Message>}{!!notice && <Message>{notice}</Message>}
      <View><DataRow label="Job status" value={row.request_status} /><DataRow label="Booking amount" value={pesos(row.quoted_base_rate)} /><DataRow label="Client payment" value={row.payment_status || 'Pending'} /><DataRow label="Confirmed amount" value={row.payment_status === 'Paid' ? pesos(row.amount || 0) : 'Not confirmed'} /><DataRow label="Paid on" value={row.paid_at ? messageDate(row.paid_at) : 'Not confirmed'} /><DataRow label="Worker payout" value={row.payout_status || 'Not requested'} /></View>
      {row.request_status === 'Completed' && !['Paid', 'Refunded'].includes(row.payment_status || '') && row.payment_method !== 'cash' && (!row.payment_provider || row.payment_provider === 'Xendit') && <Button title="Show payment QR" secondary disabled={busy} onPress={() => { setQr(row.request_id); setSelected(null); }} />}
      {intent ? <>
        <Message>Request the full service amount for Admin review. An Admin sends the sandbox payout separately.</Message><DataRow label="Amount" value={pesos(row.amount || 0)} /><DataRow label="GCash holder" value={intent.account_name} /><DataRow label="GCash number" value={intent.masked_number} />
        <Button title="Confirm payout request" busy={busy} onPress={() => void requestPayout()} /><Button title="Go back" secondary disabled={busy} onPress={() => setIntent(null)} />
      </> : canRequestPayout(row) && <>
        <Message>Your receiving account must be reviewed before requesting a payout. Booking reports, refunds or unverified payment records can prevent a request.</Message>
        <Button title="Request GCash payout" disabled={busy || receiving.loading || !!receiving.error || receiving.data?.account?.verification_status !== 'Verified' || account?.worker?.verification_status !== 'Verified'} onPress={() => { if (receiving.data?.account) setIntent({ ...receiving.data.account }); }} />
      </>}
    </Dialog>}
    {qr !== null && <PaymentQrDialog requestId={qr} onClose={() => setQr(null)} />}
  </>;
}

function PayoutHistory() {
  const [page, setPage] = useState(1), [selected, setSelected] = useState<Payout | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const sending = useRef(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const resource = useApiResource<PayoutPage>(`/worker/payouts?page=${page}`, 30000);
  const row = selected ? resource.data?.payouts.data.find(item => item.id === selected.id) || selected : null;
  const verify = async () => {
    if (!row || sending.current) return;
    sending.current = true; setBusy(true); setError(''); setNotice('');
    try { const result = await api.request<{ message: string }>(`/worker/payouts/${row.id}/refresh`, { method: 'POST', body: {} }); if (mounted.current) setNotice(result.message); }
    catch (e) { if (mounted.current) setError(e instanceof Error ? e.message : 'Unable to verify this payout.'); }
    finally { if (mounted.current) { await resource.refresh(); setBusy(false); } sending.current = false; }
  };
  return <>
    {(!!error || !!resource.error) && !selected && <Message error>{error || resource.error}</Message>}
    {resource.data && !resource.data.configuration.ready && <Message>Payout sending is awaiting platform setup. You can register your account and request eligible earnings.</Message>}
    <Button title="Refresh payouts" secondary disabled={busy || resource.loading} onPress={() => void resource.refresh()} />
    <PaymentTable title="Worker payout history" rows={(resource.data?.payouts.data || []).map(item => ({ key: item.id, label: `Payout #${item.id}`, detail: `Request #${item.request_id} · ${pesos(item.amount_centavos / 100)}`, status: item.status, accessibilityLabel: `Payout ${item.id} details`, open: () => { setSelected(item); setError(''); setNotice(''); } }))} page={page} pages={resource.data?.payouts.last_page || 1} total={resource.data?.payouts.total || 0} loading={resource.loading} disabled={busy} onPage={setPage} />
    {row && <Dialog title={`Payout #${row.id}`} busy={busy} onClose={() => { setSelected(null); setError(''); setNotice(''); }}>
      {(!!error || !!resource.error) && <Message error>{error || resource.error}</Message>}{!!notice && <Message>{notice}</Message>}
      <DataRow label="Request" value={`#${row.request_id}`} /><DataRow label="Amount" value={pesos(row.amount_centavos / 100)} /><DataRow label="Status" value={row.status} /><DataRow label="GCash holder" value={row.account_name} /><DataRow label="GCash number" value={row.masked_number} /><DataRow label="Reference" value={row.transfer?.provider_reference || row.transfer?.transfer_id || row.transfer?.reference_number || 'Not sent'} /><DataRow label="Confirmed in sandbox" value={row.received_at ? messageDate(row.received_at) : 'Not confirmed'} />
      {!!row.last_error && <Message>{row.last_error}</Message>}
      {['Sending', 'Processing', 'Reconciliation Required'].includes(row.status) && (row.transfer?.transfer_id || row.transfer?.batch_id ? <Button title="Check payout with Xendit" secondary disabled={!resource.data?.configuration.ready} busy={busy} onPress={() => void verify()} /> : <Message>An Admin must reconcile this transfer before another attempt.</Message>)}
    </Dialog>}
  </>;
}

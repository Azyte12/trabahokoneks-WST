import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Text, View } from 'react-native';
import { useColors } from '../context/ThemeContext';
import { api } from '../lib/api';
import { pesos } from '../lib/discovery';
import { messageDate } from '../lib/messaging';
import { paymentPolicy, paymentStatus, prepareCheckout } from '../lib/payments';
import type { Page as ApiPage, PayableRequest } from '../lib/types';
import { useApiResource } from '../lib/useApiResource';
import CheckoutLink from './CheckoutLink';
import QrScannerDialog from './QrScannerDialog';
import PaymentTable from './PaymentTable';
import { Button, DataRow, Dialog, Message, styles } from './ui';

export default function ClientPaymentsScreen({ targetRequestId = null }: { targetRequestId?: number | null }) {
  const colors = useColors();
  const [page, setPage] = useState(1), [selected, setSelected] = useState<PayableRequest | null>(null), [ready, setReady] = useState<{ id: number; url: string } | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(targetRequestId), [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const resource = useApiResource<ApiPage<PayableRequest>>(`/client/payable-requests?page=${page}`, 30000);
  const detail = useApiResource<{ request: PayableRequest }>(selectedId ? `/client/payable-requests/${selectedId}` : null, 30000);
  const listRefresh = resource.refresh, detailRefresh = detail.refresh;
  const refresh = useCallback(async () => { await Promise.all([listRefresh(), detailRefresh()]); }, [listRefresh, detailRefresh]);
  const action = useRef(false), mounted = useRef(true), focused = useRef(false), checked = useRef(new Map<number, number>());
  useEffect(() => {
    mounted.current = true;
    const subscription = AppState.addEventListener('change', status => { if (status === 'active') checked.current.clear(); });
    return () => { mounted.current = false; subscription.remove(); };
  }, []);
  useFocusEffect(useCallback(() => { focused.current = true; checked.current.clear(); return () => { focused.current = false; }; }, []));
  const run = useCallback(async (operation: () => Promise<void>, clearNotice = true) => {
    if (action.current) return;
    action.current = true; setBusy(true); setError(''); if (clearNotice) setNotice('');
    try { await operation(); } catch (e) { if (mounted.current) setError(e instanceof Error ? e.message : 'Unable to confirm this payment. Check the status before trying again.'); }
    finally { if (mounted.current) { await refresh(); setBusy(false); } action.current = false; }
  }, [refresh]);
  const verify = useCallback(async (rows: PayableRequest[], manual: boolean) => {
    await run(async () => {
      const results = await Promise.all(rows.map(async row => {
        checked.current.set(row.request_id, Date.now());
        try { const result = await api.request<{ payment_status: unknown }>(`/client/requests/${row.request_id}/payment-status`, { method: 'POST' }); return { id: row.request_id, status: paymentStatus(result.payment_status) }; }
        catch (e) { return { id: row.request_id, error: e instanceof Error ? e.message : 'Unable to check payment.' }; }
      }));
      if (!mounted.current) return;
      const failures = results.filter(result => result.error).map(result => result.error);
      if (failures.length) setError([...new Set(failures)].join(' '));
      setReady(previous => previous && results.some(result => result.id === previous.id && result.status && result.status !== 'Processing') ? null : previous);
      if (results.some(result => result.status === 'Paid')) setNotice('Xendit confirmed the payment.');
      else if (manual) setNotice(rows.length ? 'Payment checked. Only a confirmed provider payment will appear as Paid.' : 'Payment records refreshed.');
    }, manual);
  }, [run]);
  useEffect(() => {
    if (!focused.current || action.current || !resource.data) return;
    const candidates = new Map(resource.data.data.map(row => [row.request_id, row]));
    if (detail.data?.request) candidates.set(detail.data.request.request_id, detail.data.request);
    const rows = [...candidates.values()].filter(row => paymentPolicy(row) === 'resume' && Date.now() - (checked.current.get(row.request_id) || 0) >= 45000);
    if (rows.length) void verify(rows, false);
  }, [resource.data, detail.data, verify]);
  const prepare = () => {
    if (!detail.data?.request || detail.error) return;
    const row = detail.data.request;
    void run(async () => {
      checked.current.set(row.request_id, Date.now());
      setReady(null);
      const result = await prepareCheckout(row, (path, options) => api.request(path, options));
      if (!mounted.current) return;
      if ('url' in result) { setReady({ id: row.request_id, url: result.url }); setNotice('Checkout is ready. Open Xendit, then return here to check payment.'); }
      else setNotice(result.status === 'Paid' ? 'Xendit confirmed the payment.' : 'This payment was refunded.');
    });
  };
  const row = detail.data?.request || (selectedId === selected?.request_id ? selected : null);
  const policy = row ? paymentPolicy(row) : null;
  return <>
    <Text accessibilityRole="header" style={[styles.heading, { color: colors.text }]}>Online payments</Text><Message>Test payments only. Pay after the job is completed. Opening or returning from checkout does not confirm payment.</Message>
    <Button title="Scan payment QR" secondary disabled={busy} onPress={() => { setError(''); setNotice(''); setScanning(true); }} />
    {(!!error || !!resource.error) && !selected && <Message error>{error || resource.error}</Message>}{!!notice && !selected && <Message>{notice}</Message>}
    <Button title="Refresh payment status" secondary disabled={busy || resource.loading} onPress={() => void verify(resource.data?.data.filter(item => paymentPolicy(item) === 'resume') || [], true)} />
    <PaymentTable title="Completed booking payments" rows={(resource.data?.data || []).map(item => ({ key: item.request_id, label: `Request #${item.request_id}`, detail: pesos(item.total_amount), status: item.payment_status || 'Pending', accessibilityLabel: `Payment for request ${item.request_id}`, open: () => { setReady(null); setError(''); setNotice(''); setSelected(item); setSelectedId(item.request_id); } }))} page={page} pages={resource.data?.last_page || 1} total={resource.data?.total || 0} loading={resource.loading} disabled={busy} onPage={setPage} />
    {scanning && <QrScannerDialog onClose={() => setScanning(false)} onBooking={booking => { setScanning(false); setSelected(booking); setSelectedId(booking.request_id); setReady(null); setError(''); setNotice('Booking loaded. Review the details before opening checkout.'); }} />}
    {selectedId && <Dialog title={`Payment for request #${selectedId}`} busy={busy} onClose={() => { setSelected(null); setSelectedId(null); setReady(null); setError(''); setNotice(''); }}>
      {(!!error || !!resource.error || !!detail.error) && <Message error>{error || detail.error || resource.error}</Message>}{!!notice && <Message>{notice}</Message>}
      {!row && !detail.error && <Message>Loading your booking…</Message>}
      {row && <>
      {!!row.worker_name && <DataRow label="Worker" value={row.worker_name} />}
      <View><DataRow label="Amount" value={pesos(row.total_amount)} /><DataRow label="Payment" value={row.payment_status || 'Pending'} /><DataRow label="Completed" value={row.completed_at ? messageDate(row.completed_at) : 'Not recorded'} /></View><Text style={[styles.text, { color: colors.text }]}>{row.job_description}</Text>
      {policy === 'paid' ? <Message>Payment completed.</Message> : policy === 'refunded' ? <Message>Payment refunded.</Message> : policy === 'historical' ? <Message>This historical payment is retained. Contact support before attempting another payment.</Message> : <>
        <Message>Xendit opens in your browser. Return to Hanaply after completing or cancelling checkout.</Message>
        {ready?.id === row.request_id && !detail.error ? <CheckoutLink url={ready.url} /> : <Button title={policy === 'resume' ? 'Resume Xendit checkout' : 'Prepare test checkout'} disabled={detail.loading || !!detail.error || !detail.data} busy={busy} onPress={prepare} />}
        <Button title="Check payment status" secondary disabled={busy || detail.loading || !!detail.error} onPress={() => void verify([row], true)} />
      </>}
      </>}
    </Dialog>}
  </>;
}

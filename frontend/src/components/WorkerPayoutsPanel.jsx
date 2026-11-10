import { useCallback, useEffect, useRef, useState } from 'react';
import api from '../api/axios';
import PortalModal from './PortalModal';
import { StatusBadge } from './AdminVerificationPanel';
import { payoutError } from './PayoutAccountSettings';
import { SkeletonTableRows } from './LoadingSkeleton';

const money = cents => `₱${(Number(cents) / 100).toLocaleString('en-PH', { minimumFractionDigits:2, maximumFractionDigits:2 })}`;
export default function WorkerPayoutsPanel({ role = 'worker', version = 0, onRows }) {
  const admin = role === 'admin', endpoint = `/api/${admin ? 'admin' : 'worker'}/payouts`;
  const [data, setData] = useState(null), [page, setPage] = useState(1), [loading, setLoading] = useState(true), [busy, setBusy] = useState(false);
  const [error, setError] = useState(''), [notice, setNotice] = useState(''), [modal, setModal] = useState(null), [form, setForm] = useState({ reason:'', current_password:'', transfer_id:'' });
  const requestVersion = useRef(0);
  const rowsCallback = useRef(onRows);
  rowsCallback.current = onRows;
  const load = useCallback(async (signal, verify = false) => {
    const current = ++requestVersion.current;
    setLoading(true);
    try {
      let response = await api.get(endpoint, { signal, params:{ page } });
      if (signal?.aborted || current !== requestVersion.current) return;
      if (verify && response.data.configuration?.ready) {
        const pending = (response.data.payouts?.data || []).filter(row => ['Processing','Sending','Reconciliation Required'].includes(row.status) && (row.transfer?.transfer_id || row.transfer?.batch_id));
        const failures = [];
        await Promise.all(pending.map(async row => { try { await api.post(`${endpoint}/${row.id}/refresh`, {}); } catch (e) { failures.push(payoutError(e)); } }));
        if (signal?.aborted || current !== requestVersion.current) return;
        if (pending.length) { setNotice(''); response = await api.get(endpoint, { signal, params:{ page } }); }
        if (failures.length) setError([...new Set(failures)].join(' '));
      }
      if (!signal?.aborted && current === requestVersion.current) { setData(response.data); rowsCallback.current?.(response.data.payouts?.data || []); }
    } catch (e) { if (!signal?.aborted && current === requestVersion.current) setError(payoutError(e)); }
    finally { if (!signal?.aborted && current === requestVersion.current) setLoading(false); }
  }, [endpoint, page]);
  useEffect(() => {
    const controller = new AbortController(); load(controller.signal, true);
    const refresh = () => { if (document.visibilityState === 'visible') load(controller.signal, true); };
    const timer = setInterval(refresh, 30000); window.addEventListener('focus', refresh);
    return () => { controller.abort(); clearInterval(timer); window.removeEventListener('focus', refresh); };
  }, [load, version]);
  const open = (kind, row) => { setError(''); setModal({ kind, row }); setForm({ reason:'', current_password:'', transfer_id:'' }); };
  async function action(event) {
    event.preventDefault(); setBusy(true); setError('');
    const { kind, row } = modal;
    const payload = kind === 'send' ? { reason:form.reason, current_password:form.current_password } : kind === 'cancel' ? { reason:form.reason } : form.transfer_id ? { transfer_id:form.transfer_id } : {};
    try { const response = await api.post(`${endpoint}/${row.id}/${kind === 'reconcile' ? 'refresh' : kind}`, payload); setNotice(response.data.message); setModal(null); await load(); }
    catch (e) { setError(payoutError(e)); if (kind === 'send' && [409, 502].includes(e.response?.status)) { setModal(null); await load(); } } finally { setBusy(false); }
  }
  const rows = data?.payouts;
  return <section className="ho-panel"><div className="ho-toolbar"><h2>{admin ? 'Worker payouts' : 'Payout history'}</h2><button className="ho-button-secondary" disabled={busy || loading} onClick={() => { setError(''); setNotice(''); load(undefined, true); }}>Refresh payouts</button></div>
    <p className="ho-muted">Sandbox transfers only. Client payment and Worker receipt are tracked separately; no real money moves in test mode.</p>
    {data?.configuration && !data.configuration.ready && <p role="status" className="ho-review-note">{admin ? 'Sending is unavailable until the Xendit development key is configured and sandbox payouts are enabled. You can review receiving accounts and payout requests.' : 'Payout sending is awaiting platform setup. You can register your receiving account and request eligible earnings.'}</p>}
    {error && !modal && <p role="alert" className="ho-error">{error}</p>}{notice && <p role="status" className="ho-success">{notice}</p>}
    <div className="ho-table-wrap"><table className="ho-data-table"><caption className="ho-sr-only">Worker payout history</caption><thead><tr><th>Payout / request</th>{admin && <th>Worker</th>}<th>Amount</th><th>Receiving account</th><th>Transfer status</th><th>Reference</th><th className="ho-cell-actions">Action</th></tr></thead><tbody>
      {(rows?.data || []).map(row => <tr key={row.id}><td>#{row.id}<small>Request #{row.request_id}</small></td>{admin && <td>{row.worker_name}</td>}<td>{money(row.amount_centavos)}</td><td>{row.account_name}<small>GCash {row.masked_number}</small></td><td><StatusBadge value={row.status} />{row.received_at && <small>Confirmed in sandbox</small>}{row.last_error && <small>{row.last_error}</small>}</td><td>{row.transfer?.provider_reference || row.transfer?.transfer_id || row.transfer?.reference_number || 'Not sent'}</td><td className="ho-cell-actions"><div className="ho-table-actions">
        {admin && ['Requested','Failed'].includes(row.status) && <><button disabled={busy || !data?.configuration?.ready} onClick={() => open('send', row)}>Send test payout</button><button className="ho-button-secondary" disabled={busy} onClick={() => open('cancel', row)}>Cancel request</button></>}
        {['Sending','Processing','Reconciliation Required'].includes(row.status) && <button className="ho-button-secondary" disabled={busy || !data?.configuration?.ready} onClick={() => open('reconcile', row)}>{admin ? 'Reconcile' : 'Check payout'}</button>}
        {row.status === 'Succeeded' && <span>Test transfer confirmed</span>}
      </div></td></tr>)}
      {!rows?.data?.length && (loading ? <SkeletonTableRows columns={admin ? 7 : 6} label="Loading payouts…" /> : <tr><td colSpan={admin ? 7 : 6} className="ho-table-empty">No payout requests yet.</td></tr>)}
    </tbody></table></div>
    <nav className="ho-pagination" aria-label="Payout pagination"><span>{rows?.from || 0}–{rows?.to || 0} of {rows?.total || 0}</span><button className="ho-button-secondary" disabled={page <= 1 || loading || busy} onClick={() => setPage(page - 1)}>Previous</button><span>Page {page} of {rows?.last_page || 1}</span><button className="ho-button-secondary" disabled={!rows?.next_page_url || loading || busy} onClick={() => setPage(page + 1)}>Next</button></nav>
    {modal && <PortalModal title={{ send:'Send sandbox payout', cancel:'Cancel unsent payout', reconcile:'Check payout with Xendit' }[modal.kind]} busy={busy} onClose={() => setModal(null)}>{error && <p role="alert" className="ho-error">{error}</p>}<form className="ho-form" onSubmit={action}>
      <p>{modal.row.worker_name} · {money(modal.row.amount_centavos)} · GCash {modal.row.masked_number}</p>
      {modal.kind === 'send' && <><p>Send the full service amount in test mode. Check the Xendit test balance and reviewed recipient details before sending. A timeout requires reconciliation before another attempt.</p><label>Current password<input required type="password" autoComplete="current-password" disabled={busy} value={form.current_password} onChange={e => setForm({ ...form, current_password:e.target.value })} /></label></>}
      {modal.kind !== 'reconcile' && <label>Reason<input required minLength={5} maxLength={1000} disabled={busy} value={form.reason} onChange={e => setForm({ ...form, reason:e.target.value })} /></label>}
      {modal.kind === 'reconcile' && admin && !modal.row.transfer?.transfer_id && !modal.row.transfer?.batch_id && <><p>Find the existing transfer in Xendit using the reference shown in the table. Do not create another transfer.</p><label>Xendit transfer ID<input required placeholder="po-xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" pattern="po-[a-fA-F0-9-]{36}" disabled={busy} value={form.transfer_id} onChange={e => setForm({ ...form, transfer_id:e.target.value })} /></label></>}
      <button disabled={busy}>{modal.kind === 'send' ? 'Confirm test payout' : modal.kind === 'cancel' ? 'Cancel payout request' : 'Verify transfer status'}</button>
    </form></PortalModal>}
  </section>;
}

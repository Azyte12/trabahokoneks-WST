import { useCallback, useEffect, useState } from 'react';
import api from '../api/axios';
import ProfileSettingsPanel from './ProfileSettingsPanel';
import LoadingSkeleton, { SkeletonTableRows } from './LoadingSkeleton';
import PortalModal from './PortalModal';
import WorkerPayoutsPanel from './WorkerPayoutsPanel';
import { payoutError } from './PayoutAccountSettings';
import { StatusBadge } from './AdminVerificationPanel';

const php = value => value == null ? 'Not set' : `₱${Number(value).toLocaleString('en-PH', { minimumFractionDigits:2, maximumFractionDigits:2 })}`;
export default function AccountPaymentsPanel({ role, section }) {
  if (['Account details','Settings','Profile & services','Profile & Services','System settings','System Settings'].includes(section)) return <ProfileSettingsPanel role={role} />;
  return <PaymentRecords role={role} />;
}
function PaymentRecords({ role }) {
  const [data, setData] = useState(null), [page, setPage] = useState(1), [version, setVersion] = useState(0);
  const [busy, setBusy] = useState(true), [error, setError] = useState('');
  const [selected, setSelected] = useState(null), [account, setAccount] = useState(null), [requesting, setRequesting] = useState(false), [notice, setNotice] = useState('');
  const syncPayouts = useCallback(rows => setData(previous => {
    if (!previous?.data) return previous;
    let changed = false;
    const updated = previous.data.map(row => {
      const payout = rows.find(item => item.payment_id === row.payment_id);
      if (!payout || (row.payout_status === payout.status && row.payout_id === payout.id)) return row;
      changed = true;
      return { ...row, payout_status:payout.status, payout_id:payout.id, payout_received_at:payout.received_at };
    });
    return changed ? { ...previous, data:updated } : previous;
  }), []);
  useEffect(() => {
    if (!selected) return;
    const controller = new AbortController(); setAccount(null); setError('');
    api.get('/api/worker/payout-account', { signal:controller.signal }).then(({ data }) => { if (!controller.signal.aborted) setAccount(data.account || {}); }).catch(e => { if (!controller.signal.aborted) setError(payoutError(e)); });
    return () => controller.abort();
  }, [selected]);
  async function requestPayout(event) {
    event.preventDefault(); setRequesting(true); setError('');
    try { const { data } = await api.post(`/api/worker/payments/${selected.payment_id}/payout`, {}); syncPayouts([{ payment_id:selected.payment_id, id:data.payout_id, status:data.status }]); setNotice(data.message); setSelected(null); setVersion(value => value + 1); }
    catch (e) { setError(payoutError(e)); } finally { setRequesting(false); }
  }
  useEffect(() => {
    const controller = new AbortController(); setBusy(true); setError('');
    api.get(`/api/${role === 'client' ? 'client' : 'worker'}/payments`, { signal:controller.signal, params:{ page } })
      .then(({ data }) => { if (!controller.signal.aborted) setData(data); })
      .catch(e => { if (!controller.signal.aborted) setError(e.response?.data?.message || e.message); })
      .finally(() => { if (!controller.signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, [role, page, version]);
  return <><section className="ho-panel"><div className="ho-toolbar"><h2>{role === 'worker' ? 'Earnings' : 'Online payments'}</h2><button className="ho-button-secondary" disabled={busy || requesting} onClick={() => setVersion(value => value + 1)}>Refresh payment status</button></div>
    {role === 'worker' && <p className="ho-muted">Client payments are recorded below. Your receiving-account transfer is shown separately in payout history. <a className="ho-text-link" href="/worker/settings">Manage GCash receiving account</a></p>}
    {error && !selected && <p role="alert" className="ho-error">{error}</p>}{notice && <p role="status" className="ho-success">{notice}</p>}
    <div className="ho-table-wrap"><table className="ho-data-table"><caption className="ho-sr-only">Payment records</caption><thead><tr><th>Request</th><th>Job status</th><th>Estimate</th><th>Client payment</th><th>Method</th><th>Paid amount</th>{role === 'worker' && <><th>Worker payout</th><th className="ho-cell-actions">Action</th></>}</tr></thead><tbody>
      {(data?.data || []).map(row => <tr key={row.request_id}><td>#{row.request_id}</td><td>{row.request_status}</td><td>{php(row.quoted_base_rate)}</td><td><StatusBadge value={row.payment_status || 'Pending'} /></td><td>{row.payment_method || '—'}</td><td>{row.payment_status === 'Paid' ? php(row.amount) : '—'}</td>{role === 'worker' && <><td>{row.payout_status ? <StatusBadge value={row.payout_status} /> : 'Not requested'}</td><td className="ho-cell-actions">{row.payment_status === 'Paid' && ['Xendit','PayMongo'].includes(row.payment_provider) && row.payment_method === 'online' && row.request_status === 'Completed' && (!row.payout_status || ['Cancelled','Failed'].includes(row.payout_status)) && <button className="ho-button-secondary" disabled={busy || requesting} onClick={() => setSelected(row)}>Request payout</button>}</td></>}</tr>)}
      {!data?.data?.length && (busy ? <SkeletonTableRows columns={role === 'worker' ? 8 : 6} label="Loading payments…" /> : <tr><td colSpan={role === 'worker' ? 8 : 6} className="ho-table-empty">No records found.</td></tr>)}
    </tbody></table></div>
    <nav className="ho-pagination" aria-label="Payments pagination"><button className="ho-button-secondary" disabled={page <= 1 || busy} onClick={() => setPage(page - 1)}>Previous</button><span>Page {page}</span><button className="ho-button-secondary" disabled={!data?.next_page_url || busy} onClick={() => setPage(page + 1)}>Next</button></nav>
    {selected && <PortalModal title="Request GCash payout" busy={requesting} onClose={() => setSelected(null)}>{error && <p role="alert" className="ho-error">{error}</p>}<form className="ho-form" onSubmit={requestPayout}>
      <p>Request #{selected.request_id} · {php(selected.amount)}</p>{!account && !error ? <LoadingSkeleton variant="text" label="Loading receiving account…" /> : account?.verification_status === 'Verified' ? <p>Receiving account: {account.account_name} · GCash {account.masked_number}</p> : <p className="ho-review-note">Your GCash receiving account must be reviewed before requesting a payout. Manage it in Settings.</p>}
      <p>This requests the full service amount. An Admin sends the sandbox payout after reviewing the request. Receipt is confirmed automatically with Xendit.</p><button disabled={requesting || account?.verification_status !== 'Verified'}>Confirm payout request</button>
    </form></PortalModal>}
  </section>{role === 'worker' && <WorkerPayoutsPanel version={version} onRows={syncPayouts} />}</>;
}

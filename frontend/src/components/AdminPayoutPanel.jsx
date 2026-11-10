import { useCallback, useEffect, useState } from 'react';
import api from '../api/axios';
import PortalModal from './PortalModal';
import { StatusBadge } from './AdminVerificationPanel';
import { payoutError } from './PayoutAccountSettings';
import WorkerPayoutsPanel from './WorkerPayoutsPanel';
import LoadingSkeleton, { SkeletonTableRows } from './LoadingSkeleton';

export default function AdminPayoutPanel() {
  const [accounts, setAccounts] = useState(null), [page, setPage] = useState(1), [status, setStatus] = useState('Pending');
  const [target, setTarget] = useState(null), [detail, setDetail] = useState(null), [decision, setDecision] = useState('Verified'), [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false), [loading, setLoading] = useState(true), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const load = useCallback(async signal => { const { data } = await api.get('/api/admin/payout-accounts', { signal, params:{ page, status:status || undefined } }); if (!signal?.aborted) setAccounts(data); }, [page, status]);
  useEffect(() => { const controller = new AbortController(); setLoading(true); load(controller.signal).catch(e => { if (!controller.signal.aborted) setError(payoutError(e)); }).finally(() => { if (!controller.signal.aborted) setLoading(false); }); return () => controller.abort(); }, [load]);
  useEffect(() => {
    if (!target) return;
    const controller = new AbortController(); setDetail(null); setError(''); setReason(''); setDecision('Verified');
    api.get(`/api/admin/payout-accounts/${target}`, { signal:controller.signal }).then(({ data }) => { if (!controller.signal.aborted) setDetail(data); }).catch(e => { if (!controller.signal.aborted) setError(payoutError(e)); });
    return () => controller.abort();
  }, [target]);
  async function review(event) {
    event.preventDefault(); setBusy(true); setError('');
    try { const { data } = await api.patch(`/api/admin/payout-accounts/${target}`, { revision:detail.account.revision, decision, reason }); setNotice(data.message); setTarget(null); await load(); }
    catch (e) { setError(payoutError(e)); } finally { setBusy(false); }
  }
  return <><section className="ho-panel"><div className="ho-toolbar"><h2>GCash receiving accounts</h2><label>Review status<select value={status} disabled={busy} onChange={e => { setStatus(e.target.value); setPage(1); }}><option value="">All statuses</option>{['Pending','Verified','Rejected'].map(value => <option key={value}>{value}</option>)}</select></label></div>
    {error && !target && <p role="alert" className="ho-error">{error}</p>}{notice && <p role="status" className="ho-success">{notice}</p>}
    <div className="ho-table-wrap"><table className="ho-data-table"><caption className="ho-sr-only">GCash account reviews</caption><thead><tr><th>Worker</th><th>GCash account name</th><th>Mobile number</th><th>Review</th><th className="ho-cell-actions">Action</th></tr></thead><tbody>
      {(accounts?.data || []).map(account => <tr key={account.id}><td>{account.worker_name}</td><td>{account.account_name}</td><td>{account.masked_number}</td><td><StatusBadge value={account.verification_status} /></td><td className="ho-cell-actions"><button className="ho-button-secondary" aria-label={`Review receiving account for ${account.worker_name}`} onClick={() => setTarget(account.id)}>Review account</button></td></tr>)}
      {!accounts?.data?.length && (loading ? <SkeletonTableRows columns={5} label="Loading receiving accounts…" /> : <tr><td colSpan={5} className="ho-table-empty">No receiving accounts match this review status.</td></tr>)}
    </tbody></table></div>
    <nav className="ho-pagination" aria-label="Receiving account pagination"><span>{accounts?.from || 0}–{accounts?.to || 0} of {accounts?.total || 0}</span><button className="ho-button-secondary" disabled={page <= 1 || busy || loading} onClick={() => setPage(page - 1)}>Previous</button><span>Page {page} of {accounts?.last_page || 1}</span><button className="ho-button-secondary" disabled={!accounts?.next_page_url || busy || loading} onClick={() => setPage(page + 1)}>Next</button></nav>
    {target && <PortalModal title="Review GCash receiving account" busy={busy} onClose={() => setTarget(null)}>{error && <p role="alert" className="ho-error">{error}</p>}{!detail && !error && <LoadingSkeleton variant="profile" label="Loading receiving details…" />}{detail && <form className="ho-form" onSubmit={review}>
      <dl className="ho-detail-grid"><div><dt>Worker</dt><dd>{detail.worker_name}</dd></div><div><dt>Profile verification</dt><dd>{detail.profile_verification}</dd></div><div><dt>GCash account name</dt><dd>{detail.account.account_name}</dd></div><div><dt>GCash mobile number</dt><dd>{detail.account.account_number}</dd></div></dl>
      <dl className="ho-detail-grid"><div><dt>Street / barangay</dt><dd>{detail.account.street_line_1 || 'Needs completion'}</dd></div><div><dt>City / municipality</dt><dd>{detail.account.city || 'Needs completion'}</dd></div></dl>
      <p>Check the receiving account name, number and address with the Worker before approving. This review does not send money or prove delivery of a payout.</p>
      <label>Decision<select disabled={busy} value={decision} onChange={e => setDecision(e.target.value)}><option value="Verified">Approve receiving account</option><option value="Rejected">Reject receiving account</option></select></label>
      <label>Review reason<input required minLength={5} maxLength={1000} disabled={busy} value={reason} onChange={e => setReason(e.target.value)} /></label><button disabled={busy}>Save account review</button>
    </form>}</PortalModal>}
  </section><WorkerPayoutsPanel role="admin" /></>;
}

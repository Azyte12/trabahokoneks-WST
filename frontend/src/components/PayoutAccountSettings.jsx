import { useCallback, useEffect, useState } from 'react';
import api from '../api/axios';
import PortalModal from './PortalModal';
import { StatusBadge } from './AdminVerificationPanel';
import LoadingSkeleton from './LoadingSkeleton';

export const payoutError = error => error.response?.data?.errors ? Object.values(error.response.data.errors).flat().join(' ') : error.response?.data?.message || error.message;
export default function PayoutAccountSettings({ fullName }) {
  const [account, setAccount] = useState(null), [loading, setLoading] = useState(true), [busy, setBusy] = useState(false);
  const [form, setForm] = useState(null), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const load = useCallback(async signal => { const { data } = await api.get('/api/worker/payout-account', { signal }); if (!signal?.aborted) setAccount(data.account); }, []);
  useEffect(() => { const controller = new AbortController(); load(controller.signal).catch(e => { if (!controller.signal.aborted) setError(payoutError(e)); }).finally(() => { if (!controller.signal.aborted) setLoading(false); }); return () => controller.abort(); }, [load]);
  async function save(event) {
    event.preventDefault(); setBusy(true); setError('');
    try { const { data } = await api.put('/api/worker/payout-account', form); setAccount(data.account); setForm(null); setNotice(data.message); }
    catch (e) { setError(payoutError(e)); } finally { setBusy(false); }
  }
  return <section className="ho-panel"><h2>Receiving account</h2>
    {error && !form && <p role="alert" className="ho-error">{error}</p>}{notice && <p role="status" className="ho-success">{notice}</p>}
    <div className="ho-table-wrap"><table className="ho-data-table settings-table"><caption className="ho-sr-only">Worker receiving account</caption><thead><tr><th>Account</th><th>Details</th><th className="ho-cell-actions">Action</th></tr></thead><tbody><tr>
      <td><strong>GCash</strong></td><td>{loading ? <LoadingSkeleton variant="text" label="Loading receiving account…" /> : account ? <>{account.account_name}<small>{account.masked_number}</small><StatusBadge value={account.verification_status} />{account.review_notes && <small>{account.review_notes}</small>}</> : 'Register the GCash account that should receive your service earnings.'}</td>
      <td className="ho-cell-actions"><button className="ho-button-secondary" disabled={loading || busy} onClick={() => { setError(''); setForm({ account_name:account?.account_name || fullName || '', account_number:'', street_line_1:account?.street_line_1 || '', city:account?.city || 'Bongabong', revision:account?.revision || 0, current_password:'' }); }}>{account ? 'Edit receiving account' : 'Add receiving account'}</button></td>
    </tr></tbody></table></div>
    {form && <PortalModal title="GCash receiving account" busy={busy} onClose={() => setForm(null)}>{error && <p role="alert" className="ho-error">{error}</p>}<form className="ho-form" onSubmit={save}>
      <p>Use your own registered GCash account. An Admin reviews these details before payouts can be requested. Changes require another review.</p>
      <label>GCash account name<input required maxLength={150} disabled={busy} value={form.account_name} onChange={e => setForm({ ...form, account_name:e.target.value })} /></label>
      <label>GCash mobile number<input required type="tel" autoComplete="tel" placeholder="09XXXXXXXXX" pattern="(09[0-9]{9}|\+?639[0-9]{9})" disabled={busy} value={form.account_number} onChange={e => setForm({ ...form, account_number:e.target.value })} /></label>
      <label>Street / barangay<input required autoComplete="street-address" maxLength={255} disabled={busy} value={form.street_line_1} onChange={e => setForm({ ...form, street_line_1:e.target.value })} /></label>
      <label>City / municipality<input required autoComplete="address-level2" maxLength={100} disabled={busy} value={form.city} onChange={e => setForm({ ...form, city:e.target.value })} /></label>
      <label>Current password<input required type="password" autoComplete="current-password" disabled={busy} value={form.current_password} onChange={e => setForm({ ...form, current_password:e.target.value })} /></label>
      <button disabled={busy}>Save receiving account</button>
    </form></PortalModal>}
  </section>;
}

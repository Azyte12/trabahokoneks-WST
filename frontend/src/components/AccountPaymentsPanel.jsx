import { useEffect, useState } from 'react';
import api from '../api/axios';
import ProfileSettingsPanel from './ProfileSettingsPanel';

const php = value => value == null ? 'Not set' : `₱${Number(value).toLocaleString('en-PH', { minimumFractionDigits:2, maximumFractionDigits:2 })}`;
export default function AccountPaymentsPanel({ role, section }) {
  if (['Account details','Settings','Profile & services','Profile & Services','System settings','System Settings'].includes(section)) return <ProfileSettingsPanel role={role} />;
  return <PaymentRecords role={role} />;
}
function PaymentRecords({ role }) {
  const [data, setData] = useState(null), [page, setPage] = useState(1), [version, setVersion] = useState(0);
  const [busy, setBusy] = useState(true), [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController(); setBusy(true); setError('');
    api.get(`/api/${role === 'client' ? 'client' : 'worker'}/payments`, { signal:controller.signal, params:{ page } })
      .then(({ data }) => { if (!controller.signal.aborted) setData(data); })
      .catch(e => { if (!controller.signal.aborted) setError(e.response?.data?.message || e.message); })
      .finally(() => { if (!controller.signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, [role, page, version]);
  return <section className="ho-panel"><div className="ho-toolbar"><h2>Online payments</h2><button className="ho-button-secondary" disabled={busy} onClick={() => setVersion(value => value + 1)}>Refresh payment status</button></div>
    {error && <p role="alert" className="ho-error">{error}</p>}
    <div className="ho-table-wrap"><table className="ho-data-table"><caption className="ho-sr-only">Payment records</caption><thead><tr><th>Request</th><th>Job status</th><th>Estimate</th><th>Payment status</th><th>Method</th><th>Paid amount</th></tr></thead><tbody>
      {(data?.data || []).map(row => <tr key={row.request_id}><td>#{row.request_id}</td><td>{row.request_status}</td><td>{php(row.quoted_base_rate)}</td><td>{row.payment_status || 'Not initiated'}</td><td>{row.payment_method || '—'}</td><td>{row.payment_status === 'Paid' ? php(row.amount) : '—'}</td></tr>)}
      {!data?.data?.length && <tr><td colSpan={6} className="ho-table-empty">{busy ? 'Loading payments…' : 'No records found.'}</td></tr>}
    </tbody></table></div>
    <nav className="ho-pagination" aria-label="Payments pagination"><button className="ho-button-secondary" disabled={page <= 1 || busy} onClick={() => setPage(page - 1)}>Previous</button><span>Page {page}</span><button className="ho-button-secondary" disabled={!data?.next_page_url || busy} onClick={() => setPage(page + 1)}>Next</button></nav>
  </section>;
}

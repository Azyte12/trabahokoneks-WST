import { useCallback, useEffect, useState } from 'react';
import api from '../api/axios';
import PortalModal from './PortalModal';
import {StatusBadge} from './AdminVerificationPanel';
import AppearanceSettings from './AppearanceSettings';
import { SkeletonTableRows } from './LoadingSkeleton';

const errorText = e => {
  const errors = e.response?.data?.errors;
  if (Array.isArray(errors)) return errors.map(error => error.message).filter(Boolean).join(' ') || e.response?.data?.message || e.message;
  return errors ? Object.values(errors).flat().join(' ') : e.response?.data?.message || e.message;
};
const emptyCategory = { category_name: '', description: '', is_active: true, reason: '' };
function AccountRow({ row, onSave, busy }) {
  const [status, setStatus] = useState(row.account_status), [reason, setReason] = useState('');
  return <form className="ho-form" onSubmit={e => { e.preventDefault(); onSave(row.user_id, { account_status: status, reason }); }}>
    <h3>{row.full_name}</h3><p>{row.email} · {row.contact_number} · {row.role}</p><p>Current status: <strong>{row.account_status}</strong></p>
    <label>Account status<select value={status} onChange={e => setStatus(e.target.value)}>{['active', 'suspended', 'inactive'].map(value => <option key={value}>{value}</option>)}</select></label>
    <label>Reason<input required minLength={5} maxLength={1000} value={reason} onChange={e => setReason(e.target.value)} /></label><button disabled={busy || status === row.account_status || reason.trim().length < 5}>Save account status</button>
  </form>;
}
export default function AdminManagementPanel({ section }) {
  const accounts = ['Client accounts', 'Worker accounts'].includes(section), settings = section === 'System settings';
  const [data, setData] = useState(null), [page, setPage] = useState(1), [busy, setBusy] = useState(true), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [search, setSearch] = useState(''), [query, setQuery] = useState(''), [status, setStatus] = useState('');
  const [editing, setEditing] = useState(null), [form, setForm] = useState(emptyCategory), [ranking, setRanking] = useState(null), [loginSecurity, setLoginSecurity] = useState(null);
  const [account,setAccount]=useState(null),[categoryOpen,setCategoryOpen]=useState(false);
  const [settingsModal, setSettingsModal] = useState(null), [appearanceBusy, setAppearanceBusy] = useState(false);
  const load = useCallback(async (signal) => {
    const endpoint = settings ? '/api/admin/settings' : accounts ? '/api/admin/accounts' : '/api/skill-categories';
    const response = await api.get(endpoint, { signal, params: { page, search: query, status: status || undefined, role: section === 'Worker accounts' ? 'worker' : 'client' } });
    if (signal?.aborted) return;
    setData(response.data);
    if (settings) {
      setRanking({ ...response.data.ranking, reason: '' });
      setLoginSecurity({ ...response.data.login_security, reason: '' });
    }
  }, [settings, accounts, page, query, status, section]);
  useEffect(() => { const controller = new AbortController(); setBusy(true); load(controller.signal).catch(e => { if (!controller.signal.aborted) setError(errorText(e)); }).finally(() => { if (!controller.signal.aborted) setBusy(false); }); return () => controller.abort(); }, [load]);
  async function save(action) {
    setBusy(true); setError(''); setNotice('');
    try { const response = await action(); setNotice(response.data.message); await load(); return true; }
    catch (e) { setError(errorText(e)); return false; } finally { setBusy(false); }
  }
  const weights = [['rating_weight', 'Rating'], ['distance_weight', 'Distance'], ['completed_jobs_weight', 'Completed jobs'], ['experience_weight', 'Experience']];
  return <section className="ho-panel"><div className="ho-toolbar"><h2>{section}</h2>{!accounts&&!settings&&<button onClick={()=>{setEditing(null);setForm(emptyCategory);setError('');setCategoryOpen(true);}}>Add service category</button>}</div>{error&&!account&&!categoryOpen&&<p role="alert" className="ho-error">{error}</p>}{notice && <p role="status" className="ho-success">{notice}</p>}{busy && <p role="status">Updating…</p>}
    {accounts && <><form className="ho-table-filters" onSubmit={e => { e.preventDefault(); setPage(1); setQuery(search); }}><label>Search accounts<input value={search} onChange={e => setSearch(e.target.value)} /></label>
      <label>Filter by status<select value={status} onChange={e => { setPage(1); setStatus(e.target.value); }}><option value="">All statuses</option>{['active', 'suspended', 'inactive'].map(value => <option key={value}>{value}</option>)}</select></label><button disabled={busy}>Search</button></form>
      <div className="ho-table-wrap"><table className="ho-data-table"><caption className="ho-sr-only">{section}</caption><thead><tr><th scope="col">Name</th><th scope="col">Email</th><th scope="col">Contact</th><th scope="col">Status</th><th scope="col" className="ho-cell-actions">Action</th></tr></thead><tbody>
        {(data?.data||[]).map(row=><tr key={row.user_id}><td><strong>{row.full_name}</strong></td><td>{row.email}</td><td>{row.contact_number||'—'}</td><td><StatusBadge value={row.account_status}/></td><td className="ho-cell-actions"><button className="ho-button-secondary" disabled={busy} aria-label={`Manage ${row.full_name}`} onClick={()=>{setAccount(row);setError('');}}>Manage</button></td></tr>)}
        {!data?.data?.length&&(busy?<SkeletonTableRows columns={5} label="Loading accounts…" />:<tr><td colSpan={5} className="ho-table-empty">No accounts found.</td></tr>)}
      </tbody></table></div>
      {account&&<PortalModal title={`Manage ${account.full_name}`} busy={busy} onClose={()=>setAccount(null)}>{error&&<p role="alert" className="ho-error">{error}</p>}<AccountRow row={account} busy={busy} onSave={async(id,payload)=>{if(await save(()=>api.patch(`/api/admin/accounts/${id}/status`,payload)))setAccount(null);}}/></PortalModal>}
    </>}
    {!accounts && !settings && <>
      <div className="ho-table-wrap"><table className="ho-data-table"><caption className="ho-sr-only">Service categories</caption><thead><tr><th scope="col">Category</th><th scope="col">Description</th><th scope="col">Status</th><th scope="col" className="ho-cell-actions">Action</th></tr></thead><tbody>
        {(data?.data||[]).map(row=><tr key={row.category_id}><td><strong>{row.category_name}</strong></td><td>{row.description||'—'}</td><td><StatusBadge value={Number(row.is_active)?'active':'inactive'}/></td><td className="ho-cell-actions"><button className="ho-button-secondary" aria-label={`Edit ${row.category_name}`} onClick={()=>{setEditing(row.category_id);setForm({category_name:row.category_name,description:row.description||'',is_active:Boolean(Number(row.is_active)),reason:''});setError('');setCategoryOpen(true);}}>Edit</button></td></tr>)}
        {!data?.data?.length&&(busy?<SkeletonTableRows columns={4} label="Loading categories…" />:<tr><td colSpan={4} className="ho-table-empty">No categories found.</td></tr>)}
      </tbody></table></div>
      {categoryOpen&&<PortalModal title={editing?'Edit category':'Add service category'} onClose={()=>setCategoryOpen(false)} busy={busy}>{error&&<p role="alert" className="ho-error">{error}</p>}<form className="ho-form" onSubmit={async e => { e.preventDefault(); if (await save(() => editing ? api.put(`/api/admin/categories/${editing}`, form) : api.post('/api/admin/categories', form))) { setEditing(null); setForm(emptyCategory);setCategoryOpen(false); } }}>
      <label>Category name<input required maxLength={100} value={form.category_name} onChange={e => setForm({ ...form, category_name: e.target.value })} /></label>
      <label>Description<textarea maxLength={2000} value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} /></label>
      <label><input type="checkbox" checked={form.is_active} onChange={e => setForm({ ...form, is_active: e.target.checked })} />Active</label>
      <label>Reason<input required minLength={5} maxLength={1000} value={form.reason} onChange={e => setForm({ ...form, reason: e.target.value })} /></label><button disabled={busy}>Save category</button>
    </form></PortalModal>}</>}
    {settings && <><div className="ho-table-wrap"><table className="ho-data-table settings-table"><caption className="ho-sr-only">System settings</caption><thead><tr><th scope="col">Setting</th><th scope="col">Details</th><th scope="col" className="ho-cell-actions">Action</th></tr></thead><tbody>
      <tr><td><strong>Appearance</strong></td><td>System colors for the landing page and all portals.</td><td className="ho-cell-actions"><button className="ho-button-secondary" onClick={() => { setError(''); setSettingsModal('appearance'); }}>Edit appearance</button></td></tr>
      <tr><td><strong>Worker ranking</strong></td><td>Rating, distance, completed jobs, and experience weights.</td><td className="ho-cell-actions"><button className="ho-button-secondary" disabled={busy || !ranking} onClick={() => { setError(''); setRanking({ ...ranking, reason:'' }); setSettingsModal('ranking'); }}>Edit ranking</button></td></tr>
      <tr><td><strong>Login security</strong></td><td>{loginSecurity ? `${loginSecurity.attempt_limit} unsuccessful attempts, then a ${loginSecurity.lockout_minutes}-minute lockout.` : 'Loading login security settings…'}</td><td className="ho-cell-actions"><button className="ho-button-secondary" disabled={busy || !loginSecurity} onClick={() => { setError(''); setLoginSecurity({ ...loginSecurity, reason:'' }); setSettingsModal('login-security'); }}>Edit login attempts</button></td></tr>
      <tr><td><strong>Payments</strong></td><td>Xendit test checkout configuration.</td><td className="ho-cell-actions"><button className="ho-button-secondary" disabled={busy || !data?.payments} onClick={() => setSettingsModal('payments')}>View payment settings</button></td></tr>
    </tbody></table></div>
    {settingsModal && <PortalModal title={{ ranking:'Worker ranking', appearance:'Appearance', 'login-security':'Login security', payments:'Payment settings' }[settingsModal]} busy={busy || appearanceBusy} onClose={() => setSettingsModal(null)}>
      {error && <p role="alert" className="ho-error">{error}</p>}
      {settingsModal === 'appearance' && <AppearanceSettings onBusyChange={setAppearanceBusy} onSaved={text => { setNotice(text); setSettingsModal(null); }} />}
      {settingsModal === 'ranking' && ranking && <form className="ho-form" onSubmit={async e => { e.preventDefault(); if (await save(() => api.put('/api/admin/settings', { ...Object.fromEntries(weights.map(([key]) => [key, Number(ranking[key])])), reason: ranking.reason }))) setSettingsModal(null); }}>
      <h3>Worker ranking</h3>{weights.map(([key, label]) => <label key={key}>{label} weight (%)<input required type="number" min="0" max="100" step="0.01" value={ranking[key]} onChange={e => setRanking({ ...ranking, [key]: e.target.value })} /></label>)}
      <p>Total: {weights.reduce((sum, [key]) => sum + Number(ranking[key]), 0).toFixed(2)}%</p><label>Reason<input required minLength={5} maxLength={1000} value={ranking.reason} onChange={e => setRanking({ ...ranking, reason: e.target.value })} /></label><button disabled={busy}>Save ranking settings</button>
    </form>}
    {settingsModal === 'login-security' && loginSecurity && <form className="ho-form" onSubmit={async e => { e.preventDefault(); if (await save(() => api.put('/api/admin/settings', { login_attempt_limit: Number(loginSecurity.attempt_limit), reason: loginSecurity.reason }))) setSettingsModal(null); }}>
      <h3>Login attempts</h3><p>Users are locked out for {loginSecurity.lockout_minutes} minutes after reaching this number of unsuccessful attempts.</p><label>Maximum unsuccessful attempts<input required type="number" min="1" max="20" step="1" value={loginSecurity.attempt_limit} onChange={e => setLoginSecurity({ ...loginSecurity, attempt_limit: e.target.value })} /></label><label>Reason<input required minLength={5} maxLength={1000} value={loginSecurity.reason} onChange={e => setLoginSecurity({ ...loginSecurity, reason: e.target.value })} /></label><button disabled={busy}>Save login security</button>
    </form>}
    {settingsModal === 'payments' && <dl><dt>Mode</dt><dd>Xendit test mode</dd><dt>Checkout</dt><dd>{data.payments.configured ? 'Configured' : 'Configuration required'}</dd><dt>Webhook signature verification</dt><dd>{data.payments.webhook_configured ? 'Configured' : 'Configuration required'}</dd></dl>}
    </PortalModal>}</>}
    {!settings && <nav className="ho-pagination" aria-label="Admin records pagination"><span>{data?.from||0}–{data?.to||0} of {data?.total||0}</span><button className="ho-button-secondary" disabled={page <= 1 || busy} onClick={() => setPage(page - 1)}>Previous</button><span>Page {page} of {data?.last_page||1}</span><button className="ho-button-secondary" disabled={!data?.next_page_url || busy} onClick={() => setPage(page + 1)}>Next</button></nav>}
  </section>;
}

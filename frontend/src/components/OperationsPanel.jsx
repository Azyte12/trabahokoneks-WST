import AccountPaymentsPanel from './AccountPaymentsPanel';
import { useCallback, useEffect, useState } from 'react';
import api from '../api/axios';
import './OperationsPanel.css';

const errors = (e) => {
  const details = e.response?.data?.errors;
  return details ? Object.values(details).flat().join(' ') : (e.response?.data?.message || e.message || 'Request failed');
};
const money = v => `₱${Number(v ?? 0).toLocaleString('en-PH', {minimumFractionDigits:2,maximumFractionDigits:2})}`;
const requestDetail = j => `${j.category_name} · ${j.service_address} · ${new Date(j.scheduled_date).toLocaleString()} · ${money(j.total_amount)} provisional`;

export default function OperationsPanel({ role, section }) {
  const [rows, setRows] = useState([]);
  const specialProfile = ['Settings','Profile & services','Profile & Services','System settings','System Settings'].includes(section);
  const specialPayments = (role==='client' && section==='Payments') || (role==='worker' && section==='Earnings');
  const specialDocs = role==='admin' && section==='Worker documents';
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [reason, setReason] = useState('Reviewed supporting documents');
  const [review, setReview] = useState({});
  const [workerId, setWorkerId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [workerOptions, setWorkerOptions] = useState([]);
  const [form, setForm] = useState({job_description:'',service_address:'',scheduled_date:''});
  const endpoint = role === 'client' ? '/api/client/requests' : role === 'worker' ? '/api/worker/requests' : section === 'Audit logs' ? '/api/admin/audit-logs' : '/api/admin/verifications';
  const supported = (role === 'client' && section === 'My Requests') ||
    (role === 'worker' && ['Job requests','Active jobs','Calendar','Earnings'].includes(section)) ||
    (role === 'admin' && ['Worker verification','Audit logs'].includes(section));

  const load = useCallback(async () => {
    if (specialProfile || specialPayments || specialDocs) return <AccountPaymentsPanel role={role} section={section}/>;
  if (!supported) return;
    setBusy(true); setError('');
    try {
      const {data} = await api.get(endpoint);
      setRows(Array.isArray(data.data) ? data.data : []);
    } catch(e) { setError(errors(e)); }
    finally {setBusy(false);}
  }, [endpoint,supported]);
  useEffect(() => {load();}, [load]);
  useEffect(() => {
    if (role !== 'client' || section !== 'My Requests') return;
    api.get('/api/workers').then(({data}) => setWorkerOptions((data.data || []).filter(w => w.verification_status === 'Verified' && w.is_available)))
      .catch(e => setError(errors(e)));
  }, [role,section]);

  async function act(method,url,payload) {
    setBusy(true);setError('');setNotice('');
    try { const {data}=await api({method,url,data:payload});setNotice(data.message || 'Saved successfully');await load(); }
    catch(e) {setError(errors(e));} finally {setBusy(false);}
  }
  const selectedWorker=workerOptions.find(w=>String(w.worker_id)===String(workerId));
  const skills=selectedWorker?.skills || [];
  if (specialProfile || specialPayments || specialDocs) return <AccountPaymentsPanel role={role} section={section}/>;
  if (!supported) return <section className="ho-card"><h2>{section}</h2><p>This section is not connected yet. No database operations are available here.</p></section>;
  return <section className="ho-panel">
    <h2>{section}</h2>
    <p className="ho-muted">Live records from your Laravel database; page 1 only. Changes are stored in MySQL.</p>
    {error && <p className="ho-error" role="alert">{error}</p>}
    {notice && <p className="ho-success" role="status">{notice}</p>}
    {busy && <p role="status">Updating…</p>}
    {role==='client' && <form className="ho-card ho-form" onSubmit={e=>{e.preventDefault(); act('post','/api/client/requests',{...form,worker_id:Number(workerId),category_id:Number(categoryId)});}}>
      <h3>Request a worker</h3>
      <label>Worker<select required value={workerId} onChange={e=>{setWorkerId(e.target.value);setCategoryId('');}}><option value="">Select verified worker</option>{workerOptions.map(w=><option key={w.worker_id} value={w.worker_id}>{w.full_name} — {money(w.base_rate)} base rate</option>)}</select></label>
      <label>Service<select required value={categoryId} onChange={e=>setCategoryId(e.target.value)}><option value="">Select skill</option>{skills.map(s=><option key={s.category_id} value={s.category_id}>{s.category_name}</option>)}</select></label>
      <label>Service address<input required maxLength={255} value={form.service_address} onChange={e=>setForm(v=>({...v,service_address:e.target.value}))}/></label>
      <label>Schedule<input required type="datetime-local" value={form.scheduled_date} onChange={e=>setForm(v=>({...v,scheduled_date:e.target.value}))}/></label>
      <label>Job description<textarea required minLength={10} value={form.job_description} onChange={e=>setForm(v=>({...v,job_description:e.target.value}))}/></label>
      <p className="ho-muted">The worker's base rate is provisional; payment is not collected here.</p>
      <button disabled={busy || !workerId || !categoryId}>Send request</button>
    </form>}
    <div className="ho-list">
      {rows.length===0 && !busy && <p className="ho-card">No records found.</p>}
      {rows.filter(j => role !== 'worker' || section !== 'Active jobs' || ['Accepted','In Progress'].includes(j.status))
        .map(j=><article key={j.request_id ?? j.worker_id ?? j.log_id} className="ho-card">
          {role!=='admin' && <>
            <h3>#{j.request_id} — {role==='client'?j.worker_name:j.client_name}</h3>
            <p>{requestDetail(j)}</p><p>{j.job_description}</p><strong>Status: {j.status}</strong>
            <div className="ho-actions">
              {role==='client' && ['Pending','Accepted'].includes(j.status) && <button disabled={busy} onClick={()=>act('post',`/api/client/requests/${j.request_id}/cancel`)}>Cancel request</button>}
              {role==='client' && j.status==='Completed' && <>
                <select aria-label="Rating" value={review[j.request_id]?.rating_score||5} onChange={e=>setReview(v=>({...v,[j.request_id]:{...v[j.request_id],rating_score:Number(e.target.value)}}))}>{[5,4,3,2,1].map(n=><option key={n} value={n}>{n} stars</option>)}</select>
                <input placeholder="Review comment (optional)" value={review[j.request_id]?.review_comment||''} onChange={e=>setReview(v=>({...v,[j.request_id]:{...v[j.request_id],review_comment:e.target.value}}))}/>
                <button disabled={busy} onClick={()=>act('post',`/api/client/requests/${j.request_id}/review`,{rating_score:review[j.request_id]?.rating_score||5,review_comment:review[j.request_id]?.review_comment||''})}>Submit review</button>
              </>}
              {role==='worker' && (j.status==='Pending' ? ['Accepted','Declined'] : j.status==='Accepted' ? ['In Progress'] : j.status==='In Progress' ? ['Completed']:[]).map(status=><button disabled={busy} key={status} onClick={()=>act('patch',`/api/worker/requests/${j.request_id}/status`,{status})}>{status}</button>)}
            </div>
          </>}
          {role==='admin' && section==='Worker verification' && <>
            <h3>Worker #{j.worker_id} — {j.full_name}</h3><p>{j.email} · {j.account_status}</p><p>Current verification: <strong>{j.verification_status}</strong></p>
            <p className="ho-muted">Check real worker documents and identification before approving. This interface does not provide document preview yet.</p>
            <label>Decision reason<input value={reason} minLength={5} onChange={e=>setReason(e.target.value)}/></label>
            <div className="ho-actions">{['Verified','Needs Review','Rejected'].map(status=><button key={status} disabled={busy||reason.trim().length<5} onClick={()=>act('patch',`/api/admin/verifications/${j.worker_id}`,{verification_status:status,reason})}>{status}</button>)}</div>
          </>}
          {role==='admin' && section==='Audit logs' && <>
            <h3>{j.action_type} — {j.administrator}</h3><p>{j.description}</p><small>{j.created_at}</small>
          </>}
        </article>)}
    </div>
  </section>;
}

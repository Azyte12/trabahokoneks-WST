import AccountPaymentsPanel from './AccountPaymentsPanel';
import WorkerOnboardingPanel from './WorkerOnboardingPanel';
import AdminVerificationPanel from './AdminVerificationPanel';
import CommunicationPanel from './CommunicationPanel';
import PortalRecordsPanel from './PortalRecordsPanel';
import AdminManagementPanel from './AdminManagementPanel';
import WorkerCalendarPanel from './WorkerCalendarPanel';
import ClientRequestsPanel from './ClientRequestsPanel';
import AdminPayoutPanel from './AdminPayoutPanel';
import SubscriptionPlanPanel from './SubscriptionPlanPanel';
import { useCallback, useEffect, useRef, useState } from 'react';
import api from '../api/axios';
import './OperationsPanel.css';
import useConfirmation from './useConfirmation';
import LoadingSkeleton from './LoadingSkeleton';

const errors = (e) => {
  const details = e.response?.data?.errors;
  return details ? Object.values(details).flat().join(' ') : (e.response?.data?.message || e.message || 'Request failed');
};
const money = v => `₱${Number(v ?? 0).toLocaleString('en-PH', {minimumFractionDigits:2,maximumFractionDigits:2})}`;
const requestDetail = j => `${j.category_name} · ${j.service_address} · ${new Date(j.scheduled_date).toLocaleString()} · ${money(j.total_amount)}${j.quote_status === 'Accepted' ? ' agreed' : j.quote_status === 'Legacy' ? '' : ' estimate'}`;

export default function OperationsPanel({ role, section, preview=false, onViewAll, onChanged }) {
  const [rows, setRows] = useState([]);
  const {confirm,confirmation}=useConfirmation();
  const specialProfile = ['Settings','Profile & services','Profile & Services','System settings','System Settings'].includes(section);
  const specialPayments = (role==='client' && section==='Payments') || (role==='worker' && section==='Earnings');
  const specialDocs = role==='admin' && section==='Worker documents';
  const [busy, setBusy] = useState(true);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [review, setReview] = useState({});
  const [quotes, setQuotes] = useState({});
  const [workerId, setWorkerId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [workerOptions, setWorkerOptions] = useState([]);
  const [page, setPage] = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const [workerFilter, setWorkerFilter] = useState('all');
  const [form, setForm] = useState({job_description:'',service_address:'',scheduled_date:''});
  const loadVersion = useRef(0);
  const endpoint = role === 'client' ? '/api/client/requests' : role === 'worker' ? '/api/worker/requests' : section === 'Audit logs' ? '/api/admin/audit-logs' : '/api/admin/verifications';
  const supported = (role === 'worker' && ['Job requests','Active jobs','Calendar','Earnings'].includes(section)) ||
    (role === 'admin' && section==='Audit logs');

  const load = useCallback(async ({background=false,signal}={}) => {
    if (specialProfile || specialPayments || specialDocs) return;
  if (!supported) return;
    const version=++loadVersion.current;
    if(!background)setBusy(true);
    try {
      const workerView = section === 'Active jobs'
        ? 'active'
        : section === 'Job requests'
          ? (workerFilter === 'open_posts' ? 'open_posts' : workerFilter === 'all_open_posts' ? 'all_open_posts' : 'requests')
          : undefined;
      const {data} = await api.get(endpoint, {signal,params: {page, ...(role === 'worker' ? {view: workerView} : {})}});
      if(signal?.aborted || version!==loadVersion.current)return;
      setError('');
      setRows(Array.isArray(data.data) ? data.data : []);
      setHasNext(Boolean(data.next_page_url));
    } catch(e) { if(!signal?.aborted && version===loadVersion.current)setError(errors(e)); }
    finally {if(!signal?.aborted && version===loadVersion.current){setBusy(false);setHasLoaded(true);}}
  }, [endpoint,supported,specialProfile,specialPayments,specialDocs,page,role,section,workerFilter]);
  useEffect(() => {
    const controller=new AbortController();
    load({signal:controller.signal});
    const refresh=()=>{if(document.visibilityState==='visible')load({background:true,signal:controller.signal});};
    const interval=setInterval(refresh,10000);
    window.addEventListener('focus',refresh);
    return()=>{controller.abort();clearInterval(interval);window.removeEventListener('focus',refresh);};
  }, [load]);
  useEffect(() => {
    if (role !== 'client' || section !== 'Request a Worker') return;
    api.get('/api/workers').then(({data}) => setWorkerOptions((data.data || []).filter(w => w.verification_status === 'Verified' && w.is_available)))
      .catch(e => setError(errors(e)));
  }, [role,section]);

  async function act(method,url,payload) {
    if(url.endsWith('/status')&&!await confirm({title:`${{Accepted:'Accept this request',Declined:'Decline this request','In Progress':'Start this job',Completed:'Mark this job completed'}[payload.status] || 'Update request'}?`,message:payload.status==='Completed'?'The client will settle the agreed payment face-to-face (F2F) and can review this completed job. Confirm only after the work is finished.':`The client will be notified that the request is ${payload.status.toLowerCase()}.`,label:'Confirm change',danger:payload.status==='Declined'}))return;
    setBusy(true);setError('');setNotice('');
    try { const {data}=await api({method,url,data:payload});setNotice(data.message || 'Saved successfully');await load();onChanged?.(); }
    catch(e) {setError(errors(e));} finally {setBusy(false);}
  }
  async function exportAudit() {
    setBusy(true);setError('');
    try {
      const logs=[];let current=1,more=true;
      while(more){const {data}=await api.get('/api/admin/audit-logs',{params:{page:current}});logs.push(...data.data);more=Boolean(data.next_page_url);current++;}
      const escape=value=>{let text=String(value??'');if(/^[=+@\-\t\r]/.test(text))text="'"+text;return '"'+text.replace(/"/g,'""')+'"';};
      const rows=[['Date','Administrator','Action','Target type','Target ID','Details'],...logs.map(log=>[log.created_at,log.administrator,log.action_type,log.target_type,log.target_id,log.description])];
      const url=URL.createObjectURL(new Blob(['\uFEFF'+rows.map(row=>row.map(escape).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));const link=document.createElement('a');link.href=url;link.download='hanaply-audit-logs.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    }catch(e){setError(errors(e));}finally{setBusy(false);}
  }
  const selectedWorker=workerOptions.find(w=>String(w.worker_id)===String(workerId));
  const skills=selectedWorker?.skills || [];
  if(role==='client'&&section==='My Requests')return <ClientRequestsPanel mode="all"/>;
  if(role==='client'&&section==='Job Requests')return <ClientRequestsPanel mode="board"/>;
  if(['Subscription plan','Subscriptions'].includes(section)&&['worker','admin'].includes(role))return <SubscriptionPlanPanel role={role}/>;
  if(role==='admin'&&section==='Payouts')return <AdminPayoutPanel/>;
  if (['Messages','Notifications'].includes(section)) return <CommunicationPanel key={section} role={role} section={section}/>;
  if (role === 'admin' && ['Client accounts','Worker accounts','Rates & categories'].includes(section)) return <AdminManagementPanel key={section} section={section}/>;
  if (role === 'admin' && section === 'System settings') return <><AdminManagementPanel section={section}/><AccountPaymentsPanel role={role} section="Account details"/></>;
  if (role === 'worker' && section === 'Calendar') return <WorkerCalendarPanel />;
  if (['Reviews','Reviews & ratings','Jobs & disputes','Support'].includes(section) || (role==='admin' && section==='Payments')) return <PortalRecordsPanel key={section} section={section}/>;
  if (role === 'worker' && specialProfile && section !== 'Settings') return <WorkerOnboardingPanel />;
  if (role==='admin' && (section==='Worker verification'||specialDocs)) return <AdminVerificationPanel />;
  if (specialProfile || specialPayments) return <AccountPaymentsPanel role={role} section={section}/>;
  if (!supported) return <section className="ho-card"><h2>Page not found</h2></section>;
  return <section className="ho-panel">
    {confirmation}
    <div className="ho-toolbar"><div><h2>{preview?'Incoming requests':section}</h2>{role==='worker'&&section==='Job requests'&&!preview&&<p className="ho-muted">Browse the live Job Posts feed from clients. Claim or quote open posts that match the services you offer.</p>}</div><div className="ho-actions">{role==='worker'&&section==='Job requests'&&!preview&&<div className="ho-sub-cycle-toggle" role="group" aria-label="Filter job requests"><button type="button" className={workerFilter==='all'?'active':''} onClick={()=>{setWorkerFilter('all');setPage(1);}}>For my services</button><button type="button" className={workerFilter==='open_posts'?'active':''} onClick={()=>{setWorkerFilter('open_posts');setPage(1);}}>Matching open posts</button><button type="button" className={workerFilter==='all_open_posts'?'active':''} onClick={()=>{setWorkerFilter('all_open_posts');setPage(1);}}>All client job posts</button></div>}<button className="ho-button-secondary" disabled={busy} onClick={()=>load()}>Refresh</button>{preview&&<button onClick={onViewAll}>View all requests</button>}</div></div>
    {role==='admin' && section==='Audit logs' && <button disabled={busy} onClick={exportAudit}>Export audit logs</button>}
    {error && <p className="ho-error" role="alert">{error}</p>}
    {notice && <p className="ho-success" role="status">{notice}</p>}
    {!hasLoaded && !error ? <LoadingSkeleton label={role==='worker'?'Loading job requests…':'Loading audit logs…'} /> : busy && <p role="status">Updating…</p>}
    {role==='client' && <form className="ho-card ho-form" onSubmit={e=>{e.preventDefault(); act('post','/api/client/requests',{...form,scheduled_date:new Date(form.scheduled_date).toISOString(),worker_id:Number(workerId),category_id:Number(categoryId)});}}>
      <h3>Request a worker</h3>
      <label>Worker<select required value={workerId} onChange={e=>{setWorkerId(e.target.value);setCategoryId('');}}><option value="">Select verified worker</option>{workerOptions.map(w=><option key={w.worker_id} value={w.worker_id}>{w.full_name} — {money(w.base_rate)} base rate</option>)}</select></label>
      <label>Service<select required value={categoryId} onChange={e=>setCategoryId(e.target.value)}><option value="">Select skill</option>{skills.map(s=><option key={s.category_id} value={s.category_id}>{s.category_name}</option>)}</select></label>
      <label>Service address<input required maxLength={255} value={form.service_address} onChange={e=>setForm(v=>({...v,service_address:e.target.value}))}/></label>
      <label>Schedule<input required type="datetime-local" value={form.scheduled_date} onChange={e=>setForm(v=>({...v,scheduled_date:e.target.value}))}/></label>
      <label>Job description<textarea required minLength={10} value={form.job_description} onChange={e=>setForm(v=>({...v,job_description:e.target.value}))}/></label>
      <p className="ho-muted">Review the Worker’s quote before work begins.</p>
      <button disabled={busy || !workerId || !categoryId}>Send request</button>
    </form>}
    {role==='admin'&&section==='Audit logs'?<div className="ho-table-wrap"><table className="ho-data-table"><caption className="ho-sr-only">Audit logs</caption><thead><tr><th scope="col">Date</th><th scope="col">Administrator</th><th scope="col">Action</th><th scope="col">Target</th><th scope="col">Details</th></tr></thead><tbody>{rows.map(log=><tr key={log.log_id}><td>{new Date(log.created_at.includes('T')?log.created_at:log.created_at.replace(' ','T')+'Z').toLocaleString()}</td><td>{log.administrator}</td><td>{log.action_type}</td><td>{log.target_type} #{log.target_id}</td><td>{log.description}</td></tr>)}{!rows.length&&<tr><td colSpan={5} className="ho-table-empty">{busy?'Loading audit logs…':'No audit records found.'}</td></tr>}</tbody></table></div>:<div className="ho-list">
      {rows.length===0 && !busy && <div className="ho-card ho-empty"><h3>{role==='worker' && section==='Job requests'?'No pending requests':role==='worker' && section==='Active jobs'?'No active jobs':'No records found'}</h3><p>{role==='worker' && section==='Job requests'?'New requests assigned to your account will appear here.':role==='worker' && section==='Active jobs'?'Accepted requests will appear here.':'There are no records on this page.'}</p></div>}
      {(preview?rows.slice(0,3):rows).map(j=>{
        const posterName = role === 'client' ? j.worker_name : (j.client_name || 'Client');
        const initials = String(posterName || 'U').split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]?.toUpperCase()).join('');
        const canClaimPost = !j.is_open_post || j.matches_worker_skill !== false;
        return <article key={j.request_id ?? j.worker_id ?? j.audit_id ?? j.log_id} className={`ho-card ${role==='worker' ? 'ho-fb-post' : ''}`}>
          {role!=='admin' && <>
            <header className="ho-fb-post-head">
              <div className="ho-rev-client">
                <span className="ho-rev-avatar" aria-hidden="true">{initials}</span>
                <div>
                  <h3>#{j.request_id} — {posterName}</h3>
                  <small>📍 {j.service_address} · 🗓 {new Date(j.scheduled_date).toLocaleString()}</small>
                </div>
              </div>
              <div className="ho-fb-post-badges">
                {j.category_name && <span className="ho-badge ho-badge-info">{j.category_name}</span>}
                {j.is_open_post ? (
                  <span className="ho-open-post-tag">
                    {j.matches_worker_skill === false ? `Open post (${j.category_name})` : `🔔 Open job post · Matches your ${j.category_name} service`}
                  </span>
                ) : (
                  <span className="ho-open-post-tag">Direct booking</span>
                )}
              </div>
            </header>
            <p className="ho-sr-only">{requestDetail(j)}</p>
            <div className="ho-fb-post-body">
              <p>{j.job_description}</p>
            </div>
            <div className="ho-fb-post-meta">
              <div><span>Service:</span><strong>{j.category_name}</strong></div>
              <div><span>{j.quote_status === 'Accepted' ? 'Agreed amount:' : 'Budget / Estimate:'}</span><strong>{money(j.total_amount)}</strong></div>
              <div><span>Status:</span><strong>Status: {j.status}</strong></div>
            </div>
            {j.quote_status && j.quote_status !== 'Legacy' && <div className="ho-quote"><p>Quote: <strong>{j.quote_status}</strong>{j.quoted_amount != null && ` · ${money(j.quoted_amount)}`}</p>{j.quote_notes && <p>{j.quote_notes}</p>}
              {role === 'client' && j.quote_status === 'Proposed' && ['Pending','Accepted'].includes(j.status) && <button disabled={busy} onClick={() => act('post', `/api/client/requests/${j.request_id}/quote/accept`, {quote_version:j.quote_version})}>Accept quote of {money(j.quoted_amount)}</button>}
            </div>}
            {role === 'worker' && !preview && canClaimPost && ['Pending','Accepted'].includes(j.status) && <form className="ho-form ho-fb-quote-box" onSubmit={e => {e.preventDefault();act('put', `/api/worker/requests/${j.request_id}/quote`, {quoted_amount:Number(quotes[j.request_id]?.amount ?? j.quoted_amount ?? j.total_amount),quote_notes:quotes[j.request_id]?.notes ?? j.quote_notes ?? ''});}}>
              <div className="ho-field-grid2">
                <label>Quote amount (PHP)<input required type="number" min="1" max="1000000" step="0.01" value={quotes[j.request_id]?.amount ?? j.quoted_amount ?? j.total_amount} onChange={e => setQuotes(v => ({...v,[j.request_id]:{...v[j.request_id],amount:e.target.value}}))}/></label>
                <label>Scope of work<textarea required minLength={5} maxLength={2000} placeholder="State what is included in your quote…" value={quotes[j.request_id]?.notes ?? j.quote_notes ?? ''} onChange={e => setQuotes(v => ({...v,[j.request_id]:{...v[j.request_id],notes:e.target.value}}))}/></label>
              </div>
              <div className="ho-actions"><button disabled={busy}>Send quote</button></div>
            </form>}
            <div className="ho-actions ho-fb-post-foot">
              {role==='client' && ['Pending','Accepted'].includes(j.status) && <button className="ho-button-danger" disabled={busy} onClick={()=>act('post',`/api/client/requests/${j.request_id}/cancel`)}>Cancel request</button>}
              {role==='client' && j.status==='Completed' && !j.submitted_rating && <>
                <select aria-label="Rating" value={review[j.request_id]?.rating_score||5} onChange={e=>setReview(v=>({...v,[j.request_id]:{...v[j.request_id],rating_score:Number(e.target.value)}}))}>{[5,4,3,2,1].map(n=><option key={n} value={n}>{n} stars</option>)}</select>
                <input placeholder="Review comment (optional)" value={review[j.request_id]?.review_comment||''} onChange={e=>setReview(v=>({...v,[j.request_id]:{...v[j.request_id],review_comment:e.target.value}}))}/>
                <button disabled={busy} onClick={()=>act('post',`/api/client/requests/${j.request_id}/review`,{rating_score:review[j.request_id]?.rating_score||5,review_comment:review[j.request_id]?.review_comment||''})}>Submit review</button>
              </>}
              {role==='client' && j.submitted_rating && <p>Your rating: {j.submitted_rating}/5</p>}
              {role==='worker' && !canClaimPost && <span className="ho-muted">Add {j.category_name} in Profile &amp; services to claim this job post.</span>}
              {role==='worker' && canClaimPost && (j.status==='Pending' ? (j.is_open_post ? ['Accepted'] : ['Accepted','Declined']) : j.status==='Accepted' ? ['In Progress'] : j.status==='In Progress' ? ['Completed']:[]).map(status=><button className={status==='Declined'?'ho-button-danger':''} disabled={busy || (status==='In Progress' && !['Legacy','Accepted'].includes(j.quote_status))} key={status} onClick={()=>act('patch',`/api/worker/requests/${j.request_id}/status`,{status})}>{status === 'Accepted' ? 'Accept request' : status === 'Declined' ? 'Decline request' : status === 'In Progress' ? 'Start work' : 'Complete job'}</button>)}
            </div>
          </>}
          {role==='admin' && section==='Audit logs' && <>
            <h3>{j.action_type} — {j.administrator}</h3><p>{j.description}</p><small>{j.created_at}</small>
          </>}
        </article>;
      })}
    </div>}
    {!preview&&<nav className="ho-pagination" aria-label="Records pagination"><button className="ho-button-secondary" disabled={page <= 1 || busy} onClick={() => setPage(page - 1)}>Previous</button><span>Page {page}</span><button className="ho-button-secondary" disabled={!hasNext || busy} onClick={() => setPage(page + 1)}>Next</button></nav>}
  </section>;
}

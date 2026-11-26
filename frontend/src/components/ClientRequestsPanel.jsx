import {useCallback,useEffect,useRef,useState} from 'react';
import {useNavigate} from 'react-router-dom';
import api from '../api/axios';
import PortalModal from './PortalModal';
import ClientPostJobDialog from './ClientPostJobDialog';
import {StatusBadge} from './AdminVerificationPanel';
import useConfirmation from './useConfirmation';
import { SkeletonTableRows } from './LoadingSkeleton';

const money=value=>`₱${Number(value||0).toLocaleString('en-PH',{minimumFractionDigits:2,maximumFractionDigits:2})}`;
const errorText=e=>e.response?.data?.errors?Object.values(e.response.data.errors).flat().join(' '):e.response?.data?.message||e.message;
export default function ClientRequestsPanel({ mode = 'all' }){
  const isJobBoard = mode === 'board';
  const navigate=useNavigate(),[data,setData]=useState(null),[page,setPage]=useState(1),[busy,setBusy]=useState(true),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const [selected,setSelected]=useState(null),[rating,setRating]=useState(5),[comment,setComment]=useState('');const version=useRef(0);
  const [postingJob,setPostingJob]=useState(false);
  const [saving,setSaving]=useState(false);
  const {confirm,confirmation}=useConfirmation();
  const load=useCallback(async({background=false,signal}={})=>{
    const current=++version.current;if(!background)setBusy(true);
    try{const response=await api.get('/api/client/requests',{signal,params:{page, ...(isJobBoard ? {view:'open'} : {})}});if(signal?.aborted||current!==version.current)return;setData(response.data);setSelected(value=>value?(response.data.data.find(row=>row.request_id===value.request_id)||value):null);setError('');}
    catch(e){if(!signal?.aborted&&current===version.current)setError(errorText(e));}
    finally{if(!signal?.aborted&&current===version.current)setBusy(false);}
  },[page,isJobBoard]);
  useEffect(()=>{const controller=new AbortController();load({signal:controller.signal});const refresh=()=>{if(document.visibilityState==='visible')load({background:true,signal:controller.signal});};const interval=setInterval(refresh,10000);window.addEventListener('focus',refresh);return()=>{controller.abort();clearInterval(interval);window.removeEventListener('focus',refresh);};},[load]);
  async function act(action,payload){
    if(saving)return;
    if(action==='cancel'&&!await confirm({title:'Cancel this service request?',message:`Request #${selected.request_id} with ${selected.worker_name} will be cancelled. You can send a new request later.`,label:'Yes, cancel request',danger:true}))return;
    if(action==='quote/accept'&&!await confirm({title:'Accept the worker’s quote?',message:`You are agreeing to ${money(selected.quoted_amount)} for this job. Payment is settled face-to-face (F2F) directly with the worker once the job is completed.`,label:'Accept this amount'}))return;
    setSaving(true);setBusy(true);setError('');setNotice('');
    try{const response=await api.post(`/api/client/requests/${selected.request_id}/${action}`,payload);setNotice(response.data.message);setSelected(null);await load();}
    catch(e){setError(errorText(e));}finally{setBusy(false);setSaving(false);}
  }
  return <section className="ho-panel"><div className="ho-toolbar"><div><h2>{isJobBoard ? 'Job requests board' : 'My requests'}</h2>{isJobBoard && <p className="ho-muted">Post open job requests to notify matching workers by service category, and track posted jobs across the community.</p>}</div><div className="ho-actions"><button className="ho-button-secondary" disabled={busy} onClick={()=>load()}>Refresh</button><button type="button" className={isJobBoard ? '' : 'ho-button-secondary'} onClick={()=>setPostingJob(true)}>+ Post a job request</button><button className={isJobBoard ? 'ho-button-secondary' : ''} onClick={()=>navigate('/client/dashboard')}>Find a Worker</button></div></div>
    {confirmation}
    {postingJob&&<ClientPostJobDialog onClose={()=>setPostingJob(false)} onPosted={res=>{setPostingJob(false);setNotice(res?.message||'Job request posted!');load();}}/>}
    {error&&!selected&&<p role="alert" className="ho-error">{error}</p>}{notice&&<p role="status" className="ho-success">{notice}</p>}
    <div className="ho-table-wrap" aria-busy={busy}><table className="ho-data-table"><caption className="ho-sr-only">Client service requests</caption><thead><tr><th scope="col">Request</th>{isJobBoard && <th scope="col">Posted by</th>}<th scope="col">Worker</th><th scope="col">Service</th><th scope="col">Schedule</th><th scope="col">Amount</th><th scope="col">Quote</th><th scope="col">Status</th><th scope="col" className="ho-cell-actions">Action</th></tr></thead><tbody>
      {(data?.data||[]).map(row=><tr key={row.request_id}><td>#{row.request_id}{row.is_open_post && <small className="ho-open-post-tag">Open post</small>}</td>{isJobBoard && <td>{row.client_name || 'Client'}{row.is_own_post && <small>You</small>}</td>}<td><strong>{row.worker_name}</strong></td><td>{row.category_name}</td><td>{new Date(row.scheduled_date).toLocaleString()}</td><td>{money(row.total_amount)}{!['Legacy','Accepted'].includes(row.quote_status)&&<small>Estimate</small>}</td><td>{row.quote_status==='Legacy'?'—':row.quote_status}</td><td><StatusBadge value={row.status}/></td><td className="ho-cell-actions">{(row.is_own_post !== false) ? <button className="ho-button-secondary" disabled={busy} aria-label={`View request ${row.request_id}`} onClick={()=>{setSelected(row);setRating(5);setComment('');setError('');}}>View</button> : <span className="ho-muted">Open post</span>}</td></tr>)}
      {!data?.data?.length&&(busy?<SkeletonTableRows columns={isJobBoard ? 9 : 8} label="Loading requests…" />:<tr><td colSpan={isJobBoard ? 9 : 8} className="ho-table-empty">{isJobBoard ? 'No open job request posts yet. Click "+ Post a job request" to broadcast a job to matching workers.' : 'No requests yet. Choose a Worker to make a booking.'}</td></tr>)}
    </tbody></table></div>
    <nav className="ho-pagination" aria-label="Client requests pagination"><span>{data?.from||0}–{data?.to||0} of {data?.total||0}</span><button className="ho-button-secondary" disabled={page<=1||busy} onClick={()=>setPage(page-1)}>Previous</button><span>Page {page} of {data?.last_page||1}</span><button className="ho-button-secondary" disabled={!data?.next_page_url||busy} onClick={()=>setPage(page+1)}>Next</button></nav>
    {selected&&<PortalModal title={`Request #${selected.request_id} · ${selected.worker_name}`} onClose={()=>setSelected(null)} busy={saving} wide>
      {error&&<p role="alert" className="ho-error">{error}</p>}<div className="ho-review-heading"><StatusBadge value={selected.status}/><span>{selected.category_name}</span></div>
      <dl className="ho-detail-grid"><div><dt>Worker</dt><dd>{selected.worker_name}</dd></div><div><dt>Schedule</dt><dd>{new Date(selected.scheduled_date).toLocaleString()}</dd></div><div className="ho-detail-full"><dt>Service address</dt><dd>{selected.service_address}</dd></div><div className="ho-detail-full"><dt>Job description</dt><dd>{selected.job_description}</dd></div><div><dt>{selected.quote_status==='Accepted'?'Agreed amount':'Booking amount'}</dt><dd>{money(selected.total_amount)}</dd></div><div><dt>Quote status</dt><dd>{selected.quote_status==='Legacy'?'Existing booking':selected.quote_status}</dd></div></dl>
      {selected.quoted_amount!=null&&<section className="ho-review-section"><h3>Worker’s quote: {money(selected.quoted_amount)}</h3><p>{selected.quote_notes}</p>{selected.quote_status==='Proposed'&&['Pending','Accepted'].includes(selected.status)&&<button disabled={saving} onClick={()=>act('quote/accept',{quote_version:selected.quote_version})}>Accept quote of {money(selected.quoted_amount)}</button>}</section>}
      {['Pending','Accepted'].includes(selected.status)&&<button className="ho-button-danger" disabled={saving} onClick={()=>act('cancel')}>Cancel request</button>}
      {selected.status==='Completed'&&(selected.submitted_rating?<p>Your rating: {selected.submitted_rating}/5</p>:<form className="ho-form" onSubmit={event=>{event.preventDefault();act('review',{rating_score:Number(rating),review_comment:comment});}}><h3>Review this service</h3><label>Rating<select value={rating} onChange={event=>setRating(event.target.value)}>{[5,4,3,2,1].map(value=><option key={value} value={value}>{value} stars</option>)}</select></label><label>Review comment<textarea maxLength={2000} value={comment} onChange={event=>setComment(event.target.value)}/></label><button disabled={saving}>Submit review</button></form>)}
    </PortalModal>}
  </section>;
}

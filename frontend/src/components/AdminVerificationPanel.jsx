import { useCallback, useEffect, useRef, useState } from 'react';
import api from '../api/axios';
import PortalModal from './PortalModal';
import LoadingSkeleton, { SkeletonTableRows } from './LoadingSkeleton';

const errorText=e=>e.response?.data?.errors?Object.values(e.response.data.errors).flat().join(' '):e.response?.data?.message||e.message;
const date=value=>value?new Date(value.includes('T')?value:value.replace(' ','T')+'Z').toLocaleDateString('en-PH'):'—';
export const StatusBadge=({value})=><span className="ho-badge" data-status={value}>{value}</span>;

function WorkerReviewModal({workerId,onClose,onReviewed}) {
  const [details,setDetails]=useState(null),[loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[error,setError]=useState(''),[reason,setReason]=useState('Identity, service profile, and submitted documents verified by Admin.');
  const [preview,setPreview]=useState(null),[fileBusy,setFileBusy]=useState(false),[reload,setReload]=useState(0),[stale,setStale]=useState(false);
  const previewUrl=useRef(null),alive=useRef(true),fileRequest=useRef(0);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;fileRequest.current++;if(previewUrl.current)URL.revokeObjectURL(previewUrl.current);};},[]);
  useEffect(()=>{
    const controller=new AbortController();setLoading(true);setError('');setStale(false);setPreview(null);setFileBusy(false);fileRequest.current++;
    if(previewUrl.current){URL.revokeObjectURL(previewUrl.current);previewUrl.current=null;}
    api.get(`/api/admin/verifications/${workerId}`,{signal:controller.signal}).then(({data})=>{if(!controller.signal.aborted)setDetails(data);}).catch(e=>{if(!controller.signal.aborted)setError(errorText(e));}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return()=>controller.abort();
  },[workerId,reload]);
  async function file(document,download=false){
    setFileBusy(true);setError('');const current=++fileRequest.current;
    try{
      const response=await api.get(`/api/documents/${document.document_id}/download`,{responseType:'blob'});
      if(!alive.current||current!==fileRequest.current)return;
      const type=response.data.type;
      if(!['application/pdf','image/png','image/jpeg'].includes(type))throw new Error('This file type cannot be previewed.');
      const url=URL.createObjectURL(response.data);
      if(download){const link=window.document.createElement('a');link.href=url;link.download=`document-${document.document_id}.${type==='application/pdf'?'pdf':type==='image/png'?'png':'jpg'}`;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
      else{if(previewUrl.current)URL.revokeObjectURL(previewUrl.current);previewUrl.current=url;setPreview({url,type,name:document.document_type});}
    }catch(e){if(alive.current&&current===fileRequest.current)setError(e.response?.status?'Unable to open the private document. Reload the application and try again.':e.message);}
    finally{if(alive.current&&current===fileRequest.current)setFileBusy(false);}
  }
  async function reviewDocument(doc, reviewStatus) {
    setSaving(true);setError('');
    const docReason = reason.trim().length >= 5
      ? reason.trim()
      : `${doc.document_type} marked as ${reviewStatus} by Admin.`;
    try {
      await api.patch(`/api/admin/documents/${doc.document_id}`, {
        review_status: reviewStatus,
        reason: docReason,
      });
      setReload(value => value + 1);
    } catch (e) {
      setError(errorText(e));
    } finally {
      if (alive.current) setSaving(false);
    }
  }
  async function review(status){
    setSaving(true);setError('');
    const submittedReason = reason.trim().length >= 5
      ? reason.trim()
      : status === 'Verified'
        ? 'Identity, service profile, and submitted documents verified by Admin.'
        : status === 'Needs Review'
          ? 'Please review and update your profile or verification documents.'
          : 'Application did not meet verification requirements.';
    try{const {data}=await api.post(`/api/admin/verifications/${workerId}/review`,{verification_status:status,reason:submittedReason,review_version:details.review_version});onReviewed(data.message);}
    catch(e){setError(errorText(e));if(e.response?.status===409)setStale(true);}
    finally{if(alive.current)setSaving(false);}
  }
  const hasReadableDoc = Boolean(details?.documents?.some(doc => doc.file_available !== false));
  const hasGovId = Boolean(details?.documents?.some(doc => doc.document_type === 'Government ID'));
  const strictApprove = Boolean(
    details?.is_complete &&
    details?.user?.account_status === 'active' &&
    hasGovId &&
    hasReadableDoc
  );
  const canApprove = details?.can_approve != null ? Boolean(details.can_approve) : strictApprove;
  const missingReasons = [];
  if (details && !canApprove) {
    if (details.user?.account_status !== 'active') missingReasons.push('Account is not active');
    if (!details.worker?.bio?.trim()) missingReasons.push('Missing bio');
    if (!(Number(details.worker?.base_rate) > 0)) missingReasons.push('Missing base rate');
    if (!details.skills?.length) missingReasons.push('No service categories selected');
    if (details.worker?.latitude == null || details.worker?.longitude == null) missingReasons.push('Missing map pin coordinates');
    if (!details.documents?.length) missingReasons.push('No verification documents uploaded');
    else if (!hasReadableDoc) missingReasons.push('All uploaded document files are unreadable on disk');
  }
  return <PortalModal title={details?`Review ${details.user.full_name}`:'Review Worker application'} onClose={onClose} busy={saving} wide>
    {loading&&<LoadingSkeleton variant="profile" label="Loading application…" />}{error&&<p role="alert" className="ho-error">{error}</p>}
    {stale&&<button className="ho-button-secondary" onClick={()=>setReload(value=>value+1)}>Reload current details</button>}
    {!loading&&details&&<>
      <div className="ho-review-heading"><span>Worker #{details.worker.worker_id}</span><StatusBadge value={details.worker.verification_status}/></div>
      <section className="ho-review-section"><h3>Worker information</h3><dl className="ho-detail-grid">
        {[['Full name',details.user.full_name],['Email',details.user.email],['Contact number',details.user.contact_number],['Account status',details.user.account_status],['Base rate',`₱${Number(details.worker.base_rate).toFixed(2)}`],['Experience',`${details.worker.years_experience??'Not set'} years`],['Service radius',`${details.worker.operating_radius_km} km`],['Service coordinates',`${details.worker.latitude??'Not set'}, ${details.worker.longitude??'Not set'}`]].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value||'Not provided'}</dd></div>)}
        <div className="ho-detail-full"><dt>Services</dt><dd>{details.skills.length?details.skills.map(skill=>skill.category_name+(!Number(skill.is_active)?' (inactive)':'')).join(', '):'No services selected'}</dd></div>
        <div className="ho-detail-full"><dt>About</dt><dd>{details.worker.bio||'No service description provided.'}</dd></div>
      </dl></section>
      <section className="ho-review-section"><h3>Verification documents</h3><div className="ho-table-wrap"><table className="ho-data-table"><caption className="ho-sr-only">Uploaded Worker verification documents</caption><thead><tr><th scope="col">Document</th><th scope="col">Review status</th><th scope="col">Submitted</th><th scope="col" className="ho-cell-actions">File</th></tr></thead><tbody>
        {details.documents.map(doc=><tr key={doc.document_id}><td>{doc.document_type}{!doc.file_available&&<small>File unavailable (legacy record)</small>}</td><td><StatusBadge value={doc.review_status}/></td><td>{date(doc.created_at)}</td><td className="ho-cell-actions"><div className="ho-table-actions"><button className="ho-button-secondary" disabled={saving||fileBusy||!doc.file_available} onClick={()=>file(doc)}>View</button><button className="ho-button-secondary" disabled={saving||fileBusy||!doc.file_available} onClick={()=>file(doc,true)}>Download</button>{doc.review_status!=='Approved'&&<button type="button" disabled={saving} aria-label={`Approve ${doc.document_type}`} onClick={()=>reviewDocument(doc,'Approved')}>Approve file</button>}{doc.review_status!=='Rejected'&&<button type="button" className="ho-button-danger" disabled={saving} aria-label={`Reject ${doc.document_type}`} onClick={()=>reviewDocument(doc,'Rejected')}>Reject</button>}</div></td></tr>)}
        {!details.documents.length&&<tr><td colSpan={4} className="ho-table-empty">No documents uploaded.</td></tr>}
      </tbody></table></div>
        {preview&&<div className="ho-file-preview"><div className="ho-toolbar"><strong>{preview.name}</strong><button className="ho-button-secondary" onClick={()=>{URL.revokeObjectURL(previewUrl.current);previewUrl.current=null;setPreview(null);}}>Close preview</button></div>{preview.type==='application/pdf'?<iframe title={`${preview.name} preview`} src={preview.url} referrerPolicy="no-referrer"/>:<img alt={`${preview.name} preview`} src={preview.url}/>}</div>}
      </section>
      <div className="ho-onboarding-steps" aria-label="Approval readiness checklist" style={{marginBottom:6}}>
        <span className={`ho-step-pill ${details.user?.account_status==='active'?'done':''}`}><span>{details.user?.account_status==='active'?'✓':'!'}</span><span>Active Account</span></span>
        <span className={`ho-step-pill ${details.is_complete?'done':''}`}><span>{details.is_complete?'✓':'!'}</span><span>Complete Profile &amp; Map Pin</span></span>
        <span className={`ho-step-pill ${details.documents?.length>0?'done':''}`}><span>{details.documents?.length>0?'✓':'!'}</span><span>Documents Uploaded ({details.documents?.length||0})</span></span>
        <span className={`ho-step-pill ${hasReadableDoc?'done':''}`}><span>{hasReadableDoc?'✓':'!'}</span><span>Readable Document Files</span></span>
      </div>
      {!canApprove&&<p className="ho-review-note">Approval requires a complete service profile, an active account, a Government ID, and readable document files.{missingReasons.length > 0 && ` Missing: ${missingReasons.join(' · ')}.`}</p>}
      <label>Decision reason<textarea required minLength={5} maxLength={1000} value={reason} disabled={saving} onChange={event=>setReason(event.target.value)} placeholder="Enter verification notes (at least 5 characters)…"/></label>
      <div className="ho-custom-tags" style={{marginBottom:8}}>
        {['Identity and service documents verified.', 'Background clearance and Government ID approved.', 'Please upload a clearer Government ID.'].map(preset => (
          <button key={preset} type="button" className="ho-button-secondary" style={{minHeight:28,padding:'3px 10px',fontSize:11}} disabled={saving} onClick={() => setReason(preset)}>{preset}</button>
        ))}
      </div>
      <footer className="ho-modal-footer"><span>Apply one decision to the profile and all documents.</span><div className="ho-table-actions">
        <button className="ho-button-danger" disabled={saving||stale||reason.trim().length<5} onClick={()=>review('Rejected')}>Reject application</button>
        <button className="ho-button-secondary" disabled={saving||stale||reason.trim().length<5} onClick={()=>review('Needs Review')}>Request changes</button>
        <button disabled={saving||stale||!canApprove||reason.trim().length<5} onClick={()=>review('Verified')}>{saving?'Saving…':'Approve documents & verify'}</button>
      </div></footer>
    </>}
  </PortalModal>;
}

export default function AdminVerificationPanel(){
  const [data,setData]=useState(null),[page,setPage]=useState(1),[search,setSearch]=useState(''),[query,setQuery]=useState(''),[status,setStatus]=useState('');
  const [busy,setBusy]=useState(true),[error,setError]=useState(''),[notice,setNotice]=useState(''),[selected,setSelected]=useState(null),[reload,setReload]=useState(0);
  const load=useCallback(async signal=>{setBusy(true);try{const response=await api.get('/api/admin/verifications',{signal,params:{page,search:query,status:status||undefined}});if(signal?.aborted)return;if(response.data.last_page&&page>response.data.last_page){setPage(response.data.last_page);return;}setData(response.data);setError('');}catch(e){if(!signal?.aborted)setError(errorText(e));}finally{if(!signal?.aborted)setBusy(false);}},[page,query,status]);
  useEffect(()=>{const controller=new AbortController();load(controller.signal);return()=>controller.abort();},[load,reload]);
  return <section className="ho-panel"><div className="ho-toolbar"><h2>Worker verification</h2><button className="ho-button-secondary" disabled={busy} onClick={()=>setReload(value=>value+1)}>Refresh</button></div>
    {error&&<p role="alert" className="ho-error">{error}</p>}{notice&&<p role="status" className="ho-success">{notice}</p>}
    <form className="ho-table-filters" onSubmit={event=>{event.preventDefault();setPage(1);setQuery(search);setReload(value=>value+1);}}><label>Search Workers<input maxLength={100} value={search} onChange={event=>setSearch(event.target.value)} placeholder="Name or email"/></label><label>Verification status<select value={status} onChange={event=>{setStatus(event.target.value);setPage(1);}}><option value="">All statuses</option>{['Pending','Needs Review','Verified','Rejected'].map(value=><option key={value}>{value}</option>)}</select></label><button disabled={busy}>Search</button></form>
    <div className="ho-table-wrap" aria-busy={busy}><table className="ho-data-table"><caption className="ho-sr-only">Worker profiles and verification documents</caption><thead><tr><th scope="col">Worker</th><th scope="col">Documents</th><th scope="col">Verification</th><th scope="col">Account</th><th scope="col" className="ho-cell-actions">Action</th></tr></thead><tbody>
      {(data?.data||[]).map(worker=><tr key={worker.worker_id}><td><strong>{worker.full_name}</strong><small>{worker.email}</small></td><td>{Number(worker.document_count||0)} uploaded</td><td><StatusBadge value={worker.verification_status}/></td><td><StatusBadge value={worker.account_status}/></td><td className="ho-cell-actions"><button disabled={busy} aria-label={`Verify ${worker.full_name}`} onClick={()=>{setSelected(worker.worker_id);setNotice('');}}>Verify</button></td></tr>)}
      {!data?.data?.length&&(busy?<SkeletonTableRows columns={5} label="Loading workers for verification…" />:<tr><td className="ho-table-empty" colSpan={5}>No Workers match your filters.</td></tr>)}
    </tbody></table></div>
    <nav className="ho-pagination" aria-label="Worker verification pagination"><span>{data?.from||0}–{data?.to||0} of {data?.total||0} Workers</span><button className="ho-button-secondary" disabled={page<=1||busy} onClick={()=>setPage(page-1)}>Previous</button><span>Page {page} of {data?.last_page||1}</span><button className="ho-button-secondary" disabled={!data?.next_page_url||busy} onClick={()=>setPage(page+1)}>Next</button></nav>
    {selected!==null&&<WorkerReviewModal key={selected} workerId={selected} onClose={()=>setSelected(null)} onReviewed={message=>{setSelected(null);setNotice(message);setReload(value=>value+1);}}/>}
  </section>;
}

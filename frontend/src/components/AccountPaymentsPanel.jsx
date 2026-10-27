import {useEffect,useState} from 'react';
import api from '../api/axios';
import AccountSecurityPanel from './AccountSecurityPanel';
import ClientAddressPanel from './ClientAddressPanel';

const php = value => value == null ? 'Not set' : `₱${Number(value).toLocaleString('en-PH',{minimumFractionDigits:2,maximumFractionDigits:2})}`;
const msg = e => e.response?.data?.message || e.message || 'Request failed';
export default function AccountPaymentsPanel({role,section}) {
  const isProfile = ['Account details','Settings','Profile & services','Profile & Services','System settings','System Settings'].includes(section);
  const isDoc = role==='admin' && ['Worker documents','Worker Documents'].includes(section);
  const endpoint = isProfile ? '/api/account/profile' : isDoc ? '/api/admin/document-metadata' : role==='client' ? '/api/client/payments' : '/api/worker/payments';
  const [data,setData]=useState(null),[busy,setBusy]=useState(true),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const [form,setForm]=useState(null);
  const [starting,setStarting]=useState(null);
  const [page,setPage]=useState(1);
  const startCheckout=async(requestId)=>{
    setStarting(requestId);setError('');setNotice('');
    try {
      const {data}=await api.post(`/api/client/requests/${requestId}/checkout`);
      const url=data.checkout_url;
      if (!url || !url.startsWith('https://checkout.paymongo.com/')) throw new Error('Invalid checkout URL.');
      window.location.assign(url);
    } catch(e) {setError(msg(e));setStarting(null);} 
  };
  const refresh=()=>window.location.reload();
  useEffect(()=>{let active=true;setBusy(true);setError('');setData(null);
    api.get(endpoint,{params:{page}}).then(r=>{if (!active)return;setData(r.data);
      if(isProfile){const u=r.data.user,w=r.data.worker||{};setForm({full_name:u.full_name||'',contact_number:u.contact_number||'',bio:w.bio||'',base_rate:w.base_rate??'',operating_radius_km:w.operating_radius_km??''});}})
      .catch(e=>{if(active)setError(msg(e))}).finally(()=>{if(active)setBusy(false)});
    return ()=>{active=false};},[endpoint,isProfile,page]);
  const save=async(e)=>{e.preventDefault();setBusy(true);setNotice('');setError('');
    try {let payload={full_name:form.full_name,contact_number:form.contact_number};
      await api.patch('/api/account/profile',payload);setNotice('Profile saved.');}
    catch(e){setError(msg(e))}finally{setBusy(false)}};
  return <section className="ho-panel"><h2>{isProfile?'Account settings':isDoc?'Worker document metadata':'Online payments'}</h2>
    {busy&&<p>Loading…</p>}{error&&<p role="alert" className="ho-error">{error}</p>}{notice&&<p role="status" className="ho-success">{notice}</p>}
    {isProfile && form && <form className="ho-card ho-form" onSubmit={save}>
      <label>Full name<input required value={form.full_name} onChange={e=>setForm({...form,full_name:e.target.value})}/></label>
      <label>Contact number<input required maxLength={20} value={form.contact_number} onChange={e=>setForm({...form,contact_number:e.target.value})}/></label>
      {role==='worker'&&section!=='Account details'&&<><label>Bio<textarea value={form.bio} onChange={e=>setForm({...form,bio:e.target.value})}/></label>
        <label>Base rate (PHP)<input type="number" min="0" step="0.01" value={form.base_rate} onChange={e=>setForm({...form,base_rate:e.target.value})}/></label>
        <label>Service radius (km)<input type="number" min="1" max="200" value={form.operating_radius_km} onChange={e=>setForm({...form,operating_radius_km:e.target.value})}/></label></>}
      <button disabled={busy}>Save profile</button></form>}
    {isProfile && <AccountSecurityPanel />}
    {isProfile && role==='client' && <ClientAddressPanel />}
    {!isProfile && <><button type="button" onClick={refresh}>Refresh payment status</button><p className="ho-muted">PayMongo test payments</p>
      {(data?.data||[]).map(r=><article className="ho-card" key={r.payment_id??r.document_id??r.request_id}>
        {isDoc?<><strong>{r.worker_name} — {r.document_type}</strong><p>Review: {r.review_status}</p></>:
        <><strong>Request #{r.request_id}</strong><p>Job: {r.request_status} · Base-rate estimate: {php(r.quoted_base_rate)}</p>
        <p>Payment: {r.payment_status ?? 'Not initiated'}{r.payment_method ? ` · ${r.payment_method}` : ''}</p>
        {r.payment_method==='cash'&&<p className="ho-error">Historical cash record (online-only policy applies to new payments).</p>}
        {r.payment_status==='Paid'&&<p>Confirmed amount: {php(r.amount)}</p>}
        {role==='client' && r.request_status==='Completed' && r.payment_status!=='Paid' && r.payment_method!=='cash' &&
          <button type="button" disabled={starting===r.request_id} onClick={()=>startCheckout(r.request_id)}>
            {starting===r.request_id?'Opening PayMongo...':'Pay securely with PayMongo'}
          </button>}</>}

      </article>)}
      {!busy&&!error&&data?.data?.length===0&&<p className="ho-card">No records found.</p>}
      <nav className="ho-pagination" aria-label="Payments pagination"><button className="ho-button-secondary" disabled={page<=1||busy} onClick={()=>setPage(page-1)}>Previous</button><span>Page {page}</span><button className="ho-button-secondary" disabled={!data?.next_page_url||busy} onClick={()=>setPage(page+1)}>Next</button></nav></>}
  </section>;
}

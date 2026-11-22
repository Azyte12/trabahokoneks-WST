import { useCallback, useEffect, useState } from 'react';
import api from '../api/axios';
import LocationPickerModal,{locationPoint} from './LocationPickerModal';
import PortalModal from './PortalModal';
import useConfirmation from './useConfirmation';
import LoadingSkeleton from './LoadingSkeleton';

const message = e => e.response?.data?.errors ? Object.values(e.response.data.errors).flat().join(' ') : e.response?.data?.message || e.message;
export default function WorkerOnboardingPanel() {
  const [data, setData] = useState(null), [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [file, setFile] = useState(null), [documentType, setDocumentType] = useState('Government ID');
  const [otherChecked, setOtherChecked] = useState(false), [otherSkillsText, setOtherSkillsText] = useState('');
  const [serviceAddress, setServiceAddress] = useState('Bongabong, Oriental Mindoro');
  const [pickingLocation,setPickingLocation]=useState(false);
  const [modal,setModal]=useState(null);
  const {confirm,confirmation}=useConfirmation();
  const load = useCallback(async (signal) => {
    const { data } = await api.get('/api/worker/onboarding', {signal});
    if (signal?.aborted) return;
    setData(data);
    setForm({ bio: data.worker.bio || '', base_rate: data.worker.base_rate ?? '', operating_radius_km: data.worker.operating_radius_km ?? 10,
      years_experience: data.worker.years_experience ?? '', latitude: data.worker.latitude ?? '', longitude: data.worker.longitude ?? '', skills: data.skills.map(Number) });
    setOtherChecked(false);
    setOtherSkillsText('');
  }, []);
  useEffect(() => { const controller=new AbortController(); load(controller.signal).catch(e => {if(!controller.signal.aborted)setError(message(e));});return()=>controller.abort(); }, [load]);
  async function act(action) {
    setBusy(true); setError(''); setNotice('');
    try { const response = await action(); await load(); setNotice(response.data.message || 'Availability updated.'); setModal(null); setFile(null); }
    catch (e) { setError(message(e)); } finally { setBusy(false); }
  }
  async function availability() {
    const stopping=Boolean(data.worker.is_available);
    if(!await confirm({title:stopping?'Stop accepting bookings?':'Start accepting bookings?',message:stopping?'Clients will not be able to send new bookings. Your existing jobs will stay in your workspace.':'Your verified profile will be available for new client bookings.',label:stopping?'Stop bookings':'Accept bookings'}))return;
    act(()=>api.patch('/api/worker/availability',{is_available:!stopping}));
  }
  async function saveProfile(event) {
    event.preventDefault();
    if(data.worker.verification_status==='Verified'&&!await confirm({title:'Submit profile changes for review?',message:'Changing your service profile requires Admin review again and pauses new bookings until you are verified.',label:'Save and submit for review'}))return;
    const customSkills = otherChecked
      ? otherSkillsText.split(',').map(s => s.trim()).filter(Boolean)
      : [];
    const payload = customSkills.length > 0 ? { ...form, other_skills: customSkills } : form;
    act(()=>api.put('/api/worker/onboarding',payload));
  }
  async function download(id) {
    try {
      const response = await api.get(`/api/documents/${id}/download`, { responseType: 'blob' });
      const url = URL.createObjectURL(response.data), link = document.createElement('a');
      const extension = response.data.type === 'application/pdf' ? 'pdf' : response.data.type === 'image/png' ? 'png' : 'jpg';
      link.href = url; link.download = `document-${id}.${extension}`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) { setError(message(e)); }
  }
  return <section className="ho-panel"><h2>Profile &amp; services</h2>
    {error && !modal && <p className="ho-error" role="alert">{error}</p>}{notice && <p className="ho-success" role="status">{notice}</p>}
    {!data && !error && <LoadingSkeleton variant="profile" label="Loading service profile…" />}
    {data && <>
      <div className="ho-profile-status"><strong>Verification: {data.worker.verification_status}</strong>
        <p>Service profile: {data.is_complete ? 'Complete' : 'Incomplete'} · Identity: {data.has_approved_identity ? 'Approved' : 'Awaiting approved Government ID'}</p>
        <p>Complete your services, upload identification and background check credentials, then wait for Admin verification to receive your automatic starting rank.</p>
      </div>
      <div className="ho-table-wrap"><table className="ho-data-table ho-settings-table"><caption className="ho-sr-only">Worker profile and services settings</caption><thead><tr><th scope="col">Setting</th><th scope="col">Details</th><th scope="col" className="ho-cell-actions">Action</th></tr></thead><tbody>
        <tr><th scope="row">Service profile</th><td>{data.worker.bio || 'Tell clients about your work.'}<small>Base rate: ₱{Number(data.worker.base_rate||0).toLocaleString('en-PH')} · {data.worker.years_experience||0} years of experience</small></td><td className="ho-cell-actions"><button className="ho-button-secondary" onClick={()=>{setError('');setModal('profile');}}>Edit service profile</button></td></tr>
        <tr><th scope="row">Services &amp; work area</th><td>{data.categories.filter(category=>data.skills.map(Number).includes(Number(category.category_id))).map(category=>category.category_name).join(', ') || 'No services selected'}<small>{locationPoint(data.worker)?'Map location selected':'Choose your location'} · {data.worker.operating_radius_km||10} km service radius</small></td><td className="ho-cell-actions"><button className="ho-button-secondary" onClick={()=>{setError('');setModal('profile');}}>Edit services &amp; location</button></td></tr>
        <tr><th scope="row">Verification documents</th><td>{data.documents.length} uploaded<small>Government ID: {data.has_approved_identity?'Approved':'Awaiting approval'}</small></td><td className="ho-cell-actions"><button className="ho-button-secondary" onClick={()=>{setError('');setModal('documents');}}>Manage documents</button></td></tr>
        <tr><th scope="row">Booking availability</th><td>{data.worker.is_available?'Accepting new bookings':'Not accepting bookings'}<small>Requires a complete, verified profile and approved ID.</small></td><td className="ho-cell-actions"><button disabled={busy || (!data.worker.is_available && (data.worker.verification_status !== 'Verified' || !data.is_complete || !data.has_approved_identity))} onClick={availability}>{data.worker.is_available?'Stop accepting bookings':'Start accepting bookings'}</button></td></tr>
      </tbody></table></div>
      {modal==='profile'&&<PortalModal title="Edit service profile" busy={busy} onClose={()=>setModal(null)} wide>
      {error&&<p className="ho-error" role="alert">{error}</p>}
      <p className="ho-muted">Save your bio, rates, skills, and work area together. Changes require Admin review before new bookings can be accepted.</p>
      <form className="ho-form" onSubmit={saveProfile}>
        <label>About your services<textarea required maxLength={2000} value={form.bio} onChange={e => setForm({ ...form, bio: e.target.value })} /></label>
        {[
          ['base_rate', 'Base rate (PHP)', 1, 1000000, '0.01'], ['operating_radius_km', 'Service radius (km)', 1, 200, '0.01'],
          ['years_experience', 'Years of experience', 0, 80, '1'],
        ].map(([key, label, min, max, step]) => <label key={key}>{label}<input required type="number" min={min} max={max} step={step} value={form[key]} onChange={e => setForm({ ...form, [key]: e.target.value })} /></label>)}
        <section className="ho-location-summary"><div><h3>Service location</h3><p>{locationPoint(form)?`Confirmed map pin (${Number(form.latitude).toFixed(5)}, ${Number(form.longitude).toFixed(5)}). Save your service profile to keep it.`:'Enter your service address below, then pinpoint and confirm it on the map.'}</p><label style={{display:'block',marginTop:8}}>Service address<input type="text" maxLength={255} placeholder="e.g. Barangay Anilao, Bongabong, Oriental Mindoro" value={serviceAddress} onChange={e=>setServiceAddress(e.target.value)}/></label></div><button type="button" className="ho-button-secondary" disabled={busy} onClick={()=>setPickingLocation(true)}>{locationPoint(form)?'Change location on map':'Choose location on map'}</button></section>
        <fieldset><legend>Services offered</legend>{data.categories.map(category => <label key={category.category_id}>
          <input type="checkbox" checked={form.skills.includes(Number(category.category_id))} onChange={e => setForm({ ...form, skills: e.target.checked ? [...form.skills, Number(category.category_id)] : form.skills.filter(id => id !== Number(category.category_id)) })} />{category.category_name}
        </label>)}
        <label>
          <input type="checkbox" checked={otherChecked} onChange={e => { setOtherChecked(e.target.checked); if (!e.target.checked) setOtherSkillsText(''); }} />Other (specify job or service)
        </label>
        </fieldset>
        {otherChecked && (
          <label>Other jobs or services<input type="text" maxLength={250} placeholder="e.g. Solar Panel Cleaning, CCTV Installation" value={otherSkillsText} onChange={e => setOtherSkillsText(e.target.value)} /></label>
        )}
        <button disabled={busy || (!form.skills.length && (!otherChecked || !otherSkillsText.trim())) || !locationPoint(form)}>Save service profile</button>
      </form>
      </PortalModal>}
      {modal==='documents'&&<PortalModal title="Verification documents" busy={busy} onClose={()=>{setFile(null);setModal(null);}} wide>
      {error&&<p className="ho-error" role="alert">{error}</p>}
      <form className="ho-form" onSubmit={async e => { e.preventDefault(); if(data.worker.verification_status==='Verified'&&!await confirm({title:'Upload a new document?',message:'Your profile will need Admin review again before accepting new bookings.',label:'Upload for review'}))return; const payload = new FormData(); payload.append('document_type', documentType); payload.append('file', file); act(() => api.post('/api/worker/documents', payload)); }}>
        <h3>Private verification documents</h3><p>Government ID is required. Upload background clearance or training certificates to boost your starting rank after Admin verification. JPG, PNG or PDF, up to 5 MB.</p>
        <label>Document type<select value={documentType} onChange={e => setDocumentType(e.target.value)}>{['Government ID', 'Background clearance', 'Training certificate', 'Other supporting document'].map(type => <option key={type}>{type}</option>)}</select></label>
        <label>File<input required type="file" accept=".jpg,.jpeg,.png,.pdf" onChange={e => setFile(e.target.files[0])} /></label>
        <button disabled={busy || !file}>Upload for review</button>
      </form>
      <div className="ho-table-wrap"><table className="ho-data-table"><caption className="ho-sr-only">Uploaded verification documents</caption><thead><tr><th scope="col">Document</th><th scope="col">Review status</th><th scope="col">Action</th></tr></thead><tbody>{data.documents.map(doc=><tr key={doc.document_id}><td>{doc.document_type}</td><td>{doc.review_status}</td><td><button className="ho-button-secondary" onClick={()=>download(doc.document_id)}>Download</button></td></tr>)}{!data.documents.length&&<tr><td colSpan={3}>No documents uploaded yet.</td></tr>}</tbody></table></div>
      </PortalModal>}
    </>}
    {pickingLocation&&<LocationPickerModal value={form} initialAddress={serviceAddress} onClose={()=>setPickingLocation(false)} onConfirm={point=>{if(point.address)setServiceAddress(point.address);setForm(value=>({...value,latitude:point.latitude,longitude:point.longitude}));setPickingLocation(false);}}/>}
    {confirmation}
  </section>;
}

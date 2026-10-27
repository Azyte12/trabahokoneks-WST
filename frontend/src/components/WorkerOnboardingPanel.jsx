import { useCallback, useEffect, useState } from 'react';
import api from '../api/axios';
import LocationPickerModal,{locationPoint} from './LocationPickerModal';

const message = e => e.response?.data?.errors ? Object.values(e.response.data.errors).flat().join(' ') : e.response?.data?.message || e.message;
export default function WorkerOnboardingPanel() {
  const [data, setData] = useState(null), [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [file, setFile] = useState(null), [documentType, setDocumentType] = useState('Government ID');
  const [pickingLocation,setPickingLocation]=useState(false);
  const load = useCallback(async (signal) => {
    const { data } = await api.get('/api/worker/onboarding', {signal});
    if (signal?.aborted) return;
    setData(data);
    setForm({ bio: data.worker.bio || '', base_rate: data.worker.base_rate ?? '', operating_radius_km: data.worker.operating_radius_km ?? 10,
      years_experience: data.worker.years_experience ?? '', latitude: data.worker.latitude ?? '', longitude: data.worker.longitude ?? '', skills: data.skills.map(Number) });
  }, []);
  useEffect(() => { const controller=new AbortController(); load(controller.signal).catch(e => {if(!controller.signal.aborted)setError(message(e));});return()=>controller.abort(); }, [load]);
  async function act(action) {
    setBusy(true); setError(''); setNotice('');
    try { const response = await action(); setNotice(response.data.message || 'Availability updated.'); await load(); }
    catch (e) { setError(message(e)); } finally { setBusy(false); }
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
    {error && <p className="ho-error" role="alert">{error}</p>}{notice && <p className="ho-success" role="status">{notice}</p>}
    {!data && !error && <p>Loading profile...</p>}
    {data && <>
      <div className="ho-card"><strong>Verification: {data.worker.verification_status}</strong>
        <p>Service profile: {data.is_complete ? 'Complete' : 'Incomplete'} · Identity: {data.has_approved_identity ? 'Approved' : 'Awaiting approved Government ID'}</p>
        <p>Complete your services, upload identification, then wait for Admin verification. Changed service details or new documents require another review.</p>
        <button disabled={busy || (!data.worker.is_available && (data.worker.verification_status !== 'Verified' || !data.is_complete || !data.has_approved_identity))}
          onClick={() => act(() => api.patch('/api/worker/availability', { is_available: !data.worker.is_available }))}>
          {data.worker.is_available ? 'Stop accepting bookings' : 'Start accepting bookings'}</button>
      </div>
      <form className="ho-card ho-form" onSubmit={e => { e.preventDefault(); act(() => api.put('/api/worker/onboarding', form)); }}>
        <label>About your services<textarea required maxLength={2000} value={form.bio} onChange={e => setForm({ ...form, bio: e.target.value })} /></label>
        {[
          ['base_rate', 'Base rate (PHP)', 1, 1000000, '0.01'], ['operating_radius_km', 'Service radius (km)', 1, 200, '0.01'],
          ['years_experience', 'Years of experience', 0, 80, '1'],
        ].map(([key, label, min, max, step]) => <label key={key}>{label}<input required type="number" min={min} max={max} step={step} value={form[key]} onChange={e => setForm({ ...form, [key]: e.target.value })} /></label>)}
        <section className="ho-location-summary"><div><h3>Service location</h3><p>{locationPoint(form)?'A location is selected. Save your service profile to keep it.':'Choose where you offer your services.'}</p></div><button type="button" className="ho-button-secondary" disabled={busy} onClick={()=>setPickingLocation(true)}>{locationPoint(form)?'Change location on map':'Choose location on map'}</button></section>
        <fieldset><legend>Services offered</legend>{data.categories.map(category => <label key={category.category_id}>
          <input type="checkbox" checked={form.skills.includes(Number(category.category_id))} onChange={e => setForm({ ...form, skills: e.target.checked ? [...form.skills, Number(category.category_id)] : form.skills.filter(id => id !== Number(category.category_id)) })} />{category.category_name}
        </label>)}</fieldset>
        <button disabled={busy || !form.skills.length || !locationPoint(form)}>Save service profile</button>
      </form>
      <form className="ho-card ho-form" onSubmit={e => { e.preventDefault(); const payload = new FormData(); payload.append('document_type', documentType); payload.append('file', file); act(() => api.post('/api/worker/documents', payload)); }}>
        <h3>Private verification documents</h3><p>Government ID is required. Upload JPG, PNG or PDF, up to 5 MB. Only you and Admins can download your documents.</p>
        <label>Document type<select value={documentType} onChange={e => setDocumentType(e.target.value)}>{['Government ID', 'Training certificate', 'Other supporting document'].map(type => <option key={type}>{type}</option>)}</select></label>
        <label>File<input required type="file" accept=".jpg,.jpeg,.png,.pdf" onChange={e => setFile(e.target.files[0])} /></label>
        <button disabled={busy || !file}>Upload for review</button>
        {data.documents.map(doc => <div key={doc.document_id}>{doc.document_type} — {doc.review_status} <button type="button" onClick={() => download(doc.document_id)}>Download</button></div>)}
      </form>
    </>}
    {pickingLocation&&<LocationPickerModal value={form} onClose={()=>setPickingLocation(false)} onConfirm={point=>{setForm(value=>({...value,...point}));setPickingLocation(false);}}/>}
  </section>;
}

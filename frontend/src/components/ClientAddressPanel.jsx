import { useEffect, useState } from 'react';
import api from '../api/axios';
import LoadingSkeleton from './LoadingSkeleton';

export default function ClientAddressPanel({ embedded = false, onSaved, onBusyChange = () => {} }) {
  const [form, setForm] = useState({ address_details: '', barangay: '', municipality: 'Bongabong', province: 'Oriental Mindoro', latitude: '', longitude: '' });
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  useEffect(() => { const controller = new AbortController(); api.get('/api/client/address', { signal:controller.signal }).then(({ data }) => { if (!controller.signal.aborted && data.location) setForm(data.location); }).catch(e => { if (!controller.signal.aborted) setError(e.response?.data?.message || e.message); }).finally(() => { if (!controller.signal.aborted) setLoading(false); }); return () => controller.abort(); }, []);
  async function save(e) {
    e.preventDefault(); setBusy(true); onBusyChange(true); setError(''); setNotice('');
    try { const response = await api.put('/api/client/address', form); setNotice(response.data.message); onSaved?.(response.data.message); }
    catch (e) { setError(e.response?.data?.errors ? Object.values(e.response.data.errors).flat().join(' ') : e.response?.data?.message || e.message); } finally { setBusy(false); onBusyChange(false); }
  }
  function locate() {
    if (!navigator.geolocation) { setError('Location access is unavailable. Enter your coordinates.'); return; }
    setBusy(true); navigator.geolocation.getCurrentPosition(position => { setForm(value => ({ ...value, latitude: position.coords.latitude, longitude: position.coords.longitude })); setBusy(false); }, () => { setError('Unable to get your location. Enter your coordinates.'); setBusy(false); });
  }
  if(loading)return <LoadingSkeleton variant="form" label="Loading address…" />;
  return <form className={embedded ? 'ho-form' : 'ho-card ho-form'} onSubmit={save}>{!embedded && <h3>Default service address</h3>}{error && <p role="alert" className="ho-error">{error}</p>}{notice && <p role="status">{notice}</p>}
    {[['address_details', 'Street / address'], ['barangay', 'Barangay'], ['municipality', 'Municipality'], ['province', 'Province']].map(([key, label]) => <label key={key}>{label}<input required maxLength={key === 'address_details' ? 255 : 100} value={form[key]} onChange={e => setForm({ ...form, [key]: e.target.value })} /></label>)}
    {[['latitude', 'Latitude', -90, 90], ['longitude', 'Longitude', -180, 180]].map(([key, label, min, max]) => <label key={key}>{label}<input required type="number" step="any" min={min} max={max} value={form[key]} onChange={e => setForm({ ...form, [key]: e.target.value })} /></label>)}
    <div className="ho-actions"><button type="button" disabled={busy || loading} onClick={locate}>Use current location</button><button disabled={busy || loading}>Save service address</button></div>
  </form>;
}

import { useEffect, useState } from 'react';
import api from '../api/axios';

export default function ClientAddressPanel() {
  const [form, setForm] = useState({ address_details: '', barangay: '', municipality: 'Bongabong', province: 'Oriental Mindoro', latitude: '', longitude: '' });
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  useEffect(() => { api.get('/api/client/address').then(({ data }) => { if (data.location) setForm(data.location); }).catch(e => setError(e.response?.data?.message || e.message)); }, []);
  async function save(e) {
    e.preventDefault(); setBusy(true); setError(''); setNotice('');
    try { const response = await api.put('/api/client/address', form); setNotice(response.data.message); }
    catch (e) { setError(e.response?.data?.errors ? Object.values(e.response.data.errors).flat().join(' ') : e.response?.data?.message || e.message); } finally { setBusy(false); }
  }
  function locate() {
    if (!navigator.geolocation) { setError('Location access is unavailable. Enter your coordinates.'); return; }
    setBusy(true); navigator.geolocation.getCurrentPosition(position => { setForm(value => ({ ...value, latitude: position.coords.latitude, longitude: position.coords.longitude })); setBusy(false); }, () => { setError('Unable to get your location. Enter your coordinates.'); setBusy(false); });
  }
  return <form className="ho-card ho-form" onSubmit={save}><h3>Default service address</h3>{error && <p role="alert" className="ho-error">{error}</p>}{notice && <p role="status">{notice}</p>}
    {[['address_details', 'Street / address'], ['barangay', 'Barangay'], ['municipality', 'Municipality'], ['province', 'Province']].map(([key, label]) => <label key={key}>{label}<input required maxLength={key === 'address_details' ? 255 : 100} value={form[key]} onChange={e => setForm({ ...form, [key]: e.target.value })} /></label>)}
    {[['latitude', 'Latitude', -90, 90], ['longitude', 'Longitude', -180, 180]].map(([key, label, min, max]) => <label key={key}>{label}<input required type="number" step="any" min={min} max={max} value={form[key]} onChange={e => setForm({ ...form, [key]: e.target.value })} /></label>)}
    <div className="ho-actions"><button type="button" disabled={busy} onClick={locate}>Use current location</button><button disabled={busy}>Save service address</button></div>
  </form>;
}

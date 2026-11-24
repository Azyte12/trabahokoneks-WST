import { useEffect, useRef, useState } from 'react';
import api from '../api/axios';

export default function ClientBookingDialog({ worker, preferredCategory = '', initialDescription = '', onClose, onBooked }) {
  const dialog = useRef(null);
  const matchedSkill = (worker.skills || []).find(
    s => preferredCategory && preferredCategory !== 'All trades' && String(s.category_name).toLowerCase() === String(preferredCategory).toLowerCase()
  ) || worker.skills?.[0];
  const [form, setForm] = useState({
    category_id: matchedSkill?.category_id || '',
    service_address: '',
    scheduled_date: '',
    job_description: initialDescription && initialDescription.length >= 10 ? initialDescription : '',
  });
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  useEffect(() => { const previous = document.activeElement; dialog.current?.focus(); return () => previous?.focus(); }, []);
  useEffect(() => { let active = true; api.get('/api/client/address').then(({data}) => { if (active && data.location) setForm(value => ({...value,service_address:[data.location.address_details,data.location.barangay,data.location.municipality,data.location.province].filter(Boolean).join(', ')})); }).catch(() => {}); return () => {active=false;}; }, []);
  async function submit(e) {
    e.preventDefault(); setBusy(true); setError('');
    try {
      const { data } = await api.post('/api/client/requests', { ...form, worker_id: worker.worker_id, category_id: Number(form.category_id), scheduled_date: new Date(form.scheduled_date).toISOString() });
      onBooked(data.request_id);
    } catch (e) { setError(e.response?.data?.errors ? Object.values(e.response.data.errors).flat().join(' ') : e.response?.data?.message || 'Unable to send request.'); }
    finally { setBusy(false); }
  }
  return <div className="ho-dialog-backdrop" onClick={e => { if (e.target === e.currentTarget && !busy) onClose(); }}>
    <section ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="booking-title" className="ho-dialog" onKeyDown={e => {
      if (e.key === 'Escape' && !busy) onClose();
      if (e.key === 'Tab') { const items = dialog.current.querySelectorAll('button:not(:disabled),input,textarea,select'); const first = items[0], last = items[items.length - 1]; if (e.shiftKey && (document.activeElement === first || document.activeElement === dialog.current)) { e.preventDefault(); last?.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); } }
    }}>
      <h2 id="booking-title">Book {worker.full_name}</h2>{error && <p role="alert" className="ho-error">{error}</p>}
      <form className="ho-form" onSubmit={submit}>
        <label>Service<select required value={form.category_id} onChange={e => setForm({ ...form, category_id: e.target.value })}>{worker.skills.map(skill => <option key={skill.category_id} value={skill.category_id}>{skill.category_name}</option>)}</select></label>
        <label>Service address<input required maxLength={255} value={form.service_address} onChange={e => setForm({ ...form, service_address: e.target.value })} /></label>
        <label>Schedule<input required type="datetime-local" value={form.scheduled_date} onChange={e => setForm({ ...form, scheduled_date: e.target.value })} /></label>
        <label>Job description<textarea required minLength={10} maxLength={3000} value={form.job_description} onChange={e => setForm({ ...form, job_description: e.target.value })} /></label>
        <p>Base rate: ₱{Number(worker.base_rate).toFixed(2)}. Review and accept the Worker’s quote before work begins.</p>
        <div className="ho-actions"><button type="button" disabled={busy} onClick={onClose}>Cancel</button><button disabled={busy}>{busy ? 'Sending…' : 'Send request'}</button></div>
      </form>
    </section>
  </div>;
}

import { useCallback, useEffect, useState } from 'react';
import api from '../api/axios';
import LoadingSkeleton from './LoadingSkeleton';

const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const dateKey = value => { const parts = new Intl.DateTimeFormat('en', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(value)); const part = name => parts.find(p => p.type === name).value; return `${part('year')}-${part('month')}-${part('day')}`; };
export default function WorkerCalendarPanel() {
  const [month, setMonth] = useState(dateKey(new Date()).slice(0, 7)), [selected, setSelected] = useState(dateKey(new Date()));
  const [jobs, setJobs] = useState([]), [slots, setSlots] = useState([]), [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [loaded, setLoaded] = useState(false);
  const load = useCallback(async (signal) => { const { data } = await api.get('/api/worker/calendar', { signal, params: { month } }); if(signal?.aborted)return;setJobs(data.jobs); setSlots(data.availability.map(slot => ({ day_of_week: Number(slot.day_of_week), start_time: slot.start_time.slice(0, 5), end_time: slot.end_time.slice(0, 5) }))); }, [month]);
  useEffect(() => { const controller=new AbortController();setBusy(true); load(controller.signal).catch(e => {if(!controller.signal.aborted)setError(e.response?.data?.message || e.message);}).finally(() => {if(!controller.signal.aborted){setBusy(false);setLoaded(true);}});return()=>controller.abort(); }, [load]);
  async function save(e) {
    e.preventDefault(); setBusy(true); setError(''); setNotice('');
    try { const response = await api.put('/api/worker/schedule', { availability: slots }); setNotice(response.data.message); }
    catch (e) { setError(e.response?.data?.errors ? Object.values(e.response.data.errors).flat().join(' ') : e.response?.data?.message || e.message); } finally { setBusy(false); }
  }
  const first = new Date(`${month}-01T12:00:00`), count = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const update = (index, key, value) => setSlots(slots.map((slot, i) => i === index ? { ...slot, [key]: value } : slot));
  if(!loaded&&!error)return <section className="ho-panel"><h2>Calendar</h2><LoadingSkeleton variant="profile" label="Loading calendar and working hours…" /></section>;
  return <section className="ho-panel"><h2>Calendar</h2>{error && <p role="alert" className="ho-error">{error}</p>}{notice && <p role="status" className="ho-success">{notice}</p>}
    <label>Month<input type="month" required value={month} onChange={e => { if (e.target.value) { setMonth(e.target.value); setSelected(`${e.target.value}-01`); } }} /></label>
    <div className="ho-card"><div className="ho-calendar">{days.map(day => <strong key={day}>{day.slice(0, 3)}</strong>)}{Array.from({ length: first.getDay() }, (_, i) => <span key={`blank-${i}`} />)}
      {Array.from({ length: count }, (_, i) => { const key = `${month}-${String(i + 1).padStart(2, '0')}`, appointments = jobs.filter(job => dateKey(job.scheduled_date) === key); return <button key={key} aria-pressed={selected === key} className={selected === key ? 'selected' : ''} onClick={() => setSelected(key)}>{i + 1}{appointments.length > 0 && <small>{appointments.length} {appointments.length === 1 ? 'job' : 'jobs'}</small>}</button>; })}</div></div>
    <h3>{selected}</h3>{jobs.filter(job => dateKey(job.scheduled_date) === selected).map(job => <article className="ho-card" key={job.request_id}><h3>#{job.request_id} · {job.client_name}</h3><p>{new Date(job.scheduled_date).toLocaleTimeString('en-PH', { timeZone: 'Asia/Manila', hour: '2-digit', minute: '2-digit' })} · {job.status}</p><p>{job.job_description}</p><p>{job.service_address}</p></article>)}
    {!jobs.some(job => dateKey(job.scheduled_date) === selected) && <p>No appointments on this day.</p>}
    <form className="ho-card ho-form" onSubmit={save}><h3>Weekly working hours</h3><p>Philippine time. If no hours are set, Clients can request any time while you are available.</p>
      {slots.map((slot, index) => <div className="ho-slot" key={index}><label>Day<select value={slot.day_of_week} onChange={e => update(index, 'day_of_week', Number(e.target.value))}>{days.map((day, i) => <option key={day} value={i}>{day}</option>)}</select></label><label>Start time<input required type="time" value={slot.start_time} onChange={e => update(index, 'start_time', e.target.value)} /></label><label>End time<input required type="time" value={slot.end_time} onChange={e => update(index, 'end_time', e.target.value)} /></label><button type="button" onClick={() => setSlots(slots.filter((_, i) => index !== i))}>Remove hours</button></div>)}
      <div className="ho-actions"><button type="button" disabled={busy || slots.length >= 21} onClick={() => setSlots([...slots, { day_of_week: 1, start_time: '08:00', end_time: '17:00' }])}>Add working hours</button><button disabled={busy}>Save working hours</button></div>
    </form>
  </section>;
}

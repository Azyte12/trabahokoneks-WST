import { useState } from 'react';
import api from '../api/axios';

export default function AccountSecurityPanel({ embedded = false, onSaved, onBusyChange = () => {} }) {
  const [form, setForm] = useState({ current_password: '', password: '', password_confirmation: '' }), [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  async function save(e) {
    e.preventDefault(); setBusy(true); onBusyChange(true); setError(''); setNotice('');
    try { const { data } = await api.post('/api/account/password', form); setNotice(data.message); setForm({ current_password: '', password: '', password_confirmation: '' }); onSaved?.(data.message); }
    catch (e) { setError(e.response?.data?.errors ? Object.values(e.response.data.errors).flat().join(' ') : e.response?.data?.message || e.message); } finally { setBusy(false); onBusyChange(false); }
  }
  return <form className={embedded ? 'ho-form' : 'ho-card ho-form'} onSubmit={save}>{!embedded && <h3>Change password</h3>}{error && <p role="alert" className="ho-error">{error}</p>}{notice && <p role="status" className="ho-success">{notice}</p>}
    {[['current_password', 'Current password'], ['password', 'New password'], ['password_confirmation', 'Confirm new password']].map(([key, label]) => <label key={key}>{label}<input required type="password" autoComplete={key === 'current_password' ? 'current-password' : 'new-password'} minLength={key === 'current_password' ? undefined : 8} maxLength={255} value={form[key]} onChange={e => setForm({ ...form, [key]: e.target.value })} /></label>)}<button disabled={busy}>Change password</button>
  </form>;
}

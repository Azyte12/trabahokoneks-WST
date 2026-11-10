import { useCallback, useEffect, useRef, useState } from 'react';
import api from '../api/axios';
import PortalModal from './PortalModal';
import ProfileAvatar from './ProfileAvatar';
import AccountSecurityPanel from './AccountSecurityPanel';
import ClientAddressPanel from './ClientAddressPanel';
import PayoutAccountSettings from './PayoutAccountSettings';
import LoadingSkeleton from './LoadingSkeleton';

const message = e => e.response?.data?.errors ? Object.values(e.response.data.errors).flat().join(' ') : e.response?.data?.message || e.message;
export default function ProfileSettingsPanel({ role }) {
  const [user, setUser] = useState(null), [form, setForm] = useState(null), [modal, setModal] = useState(null);
  const [busy, setBusy] = useState(false), [loading, setLoading] = useState(true), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [photo, setPhoto] = useState(null), [preview, setPreview] = useState(null);
  const alive = useRef(false);
  const load = useCallback(async signal => { const { data } = await api.get('/api/account/profile', { signal }); if (!signal?.aborted && alive.current) setUser(data.user); }, []);
  useEffect(() => { alive.current = true; const controller = new AbortController(); load(controller.signal).catch(e => { if (!controller.signal.aborted) setError(message(e)); }).finally(() => { if (!controller.signal.aborted) setLoading(false); }); return () => { alive.current = false; controller.abort(); }; }, [load]);
  useEffect(() => { if (!photo) { setPreview(null); return; } const url = URL.createObjectURL(photo); setPreview(url); return () => URL.revokeObjectURL(url); }, [photo]);
  function open(value) { setError(''); setNotice(''); setPhoto(null); setForm({ full_name: user.full_name || '', contact_number: user.contact_number || '' }); setModal(value); }
  async function saved(text) {
    if (!alive.current) return;
    setModal(null); setNotice(text); window.dispatchEvent(new Event('hanaply:profile-updated'));
    try { await load(); } catch (e) { if (alive.current) setError(message(e)); }
  }
  async function save(action) {
    setBusy(true); setError('');
    try { const { data } = await action(); await saved(data.message || 'Settings saved.'); }
    catch (e) { if (alive.current) setError(message(e)); }
    finally { if (alive.current) setBusy(false); }
  }
  return <section className="ho-panel"><h2>Account settings</h2>
    {loading && !user && <LoadingSkeleton variant="profile" label="Loading account settings…" />}{error && !modal && <p role="alert" className="ho-error">{error}</p>}{notice && <p role="status" className="ho-success">{notice}</p>}
    {!loading && !user && <button className="ho-button-secondary" onClick={() => { setLoading(true); setError(''); load().catch(e => setError(message(e))).finally(() => setLoading(false)); }}>Retry account settings</button>}
    {user && <div className="ho-table-wrap"><table className="ho-data-table settings-table"><caption className="ho-sr-only">Account settings</caption><thead><tr><th scope="col">Setting</th><th scope="col">Details</th><th scope="col" className="ho-cell-actions">Action</th></tr></thead><tbody>
      <tr><td><strong>Profile picture</strong></td><td><ProfileAvatar user={user} /></td><td className="ho-cell-actions"><button className="ho-button-secondary" onClick={() => open('photo')}>Change picture</button></td></tr>
      <tr><td><strong>Profile details</strong></td><td>{user.full_name}<small>{user.email}</small><small>{user.contact_number || 'No contact number'}</small></td><td className="ho-cell-actions"><button className="ho-button-secondary" onClick={() => open('profile')}>Edit profile</button></td></tr>
      <tr><td><strong>Password</strong></td><td>Change your password and sign out other sessions.</td><td className="ho-cell-actions"><button className="ho-button-secondary" onClick={() => open('password')}>Change password</button></td></tr>
      {role === 'client' && <tr><td><strong>Default service address</strong></td><td>The address used when requesting a worker.</td><td className="ho-cell-actions"><button className="ho-button-secondary" onClick={() => open('address')}>Edit address</button></td></tr>}
    </tbody></table></div>}
    {role === 'worker' && user && <PayoutAccountSettings fullName={user.full_name} />}
    {modal && <PortalModal title={{ profile:'Edit profile', photo:'Profile picture', password:'Change password', address:'Default service address' }[modal]} busy={busy} onClose={() => setModal(null)}>
      {error && <p role="alert" className="ho-error">{error}</p>}
      {modal === 'profile' && <form className="ho-form" onSubmit={e => { e.preventDefault(); save(() => api.patch('/api/account/profile', form)); }}>
        <label>Full name<input required maxLength={150} disabled={busy} value={form.full_name} onChange={e => setForm({ ...form, full_name:e.target.value })} /></label>
        <label>Contact number<input required maxLength={20} disabled={busy} value={form.contact_number} onChange={e => setForm({ ...form, contact_number:e.target.value })} /></label>
        {role === 'worker' && <p className="ho-muted">Changing your name requires Admin verification again. Manage skills, rates, and documents under Profile &amp; services.</p>}
        <button disabled={busy}>Save profile</button>
      </form>}
      {modal === 'photo' && <form className="ho-form" onSubmit={e => { e.preventDefault(); const body = new FormData(); body.append('photo', photo); save(() => api.post('/api/account/photo', body)); }}>
        <div className="settings-photo"><ProfileAvatar user={{ ...user, avatar_url:preview || user.avatar_url }} large /><p>JPEG, PNG, or WebP. Up to 3 MB and 4096 × 4096 pixels.</p></div>
        <label>Choose picture<input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={e => { const file = e.target.files?.[0]; setError(''); if (file && (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 3 * 1024 * 1024)) { setError('Choose a JPEG, PNG, or WebP image up to 3 MB.'); setPhoto(null); e.target.value = ''; } else setPhoto(file || null); }} /></label>
        <div className="ho-actions">{user.avatar_url && <button type="button" className="ho-button-danger" disabled={busy} onClick={() => save(() => api.delete('/api/account/photo'))}>Remove picture</button>}<button disabled={busy || !photo}>Save picture</button></div>
      </form>}
      {modal === 'password' && <AccountSecurityPanel embedded onSaved={saved} onBusyChange={setBusy} />}
      {modal === 'address' && <ClientAddressPanel embedded onSaved={saved} onBusyChange={setBusy} />}
    </PortalModal>}
  </section>;
}

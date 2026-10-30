import { useState } from 'react';
import api from '../api/axios';
import { defaultPalette, themeVariables, useAppearance } from './AppearanceProvider';

const labels = { primary:'Primary', accent:'Accent', background:'Page background', surface:'Tables and forms', text:'Main text', muted:'Secondary text', border:'Borders', sidebar:'Sidebar', sidebar_text:'Sidebar text', success:'Success', warning:'Warning', danger:'Errors', info:'Information' };
export default function AppearanceSettings({ onSaved, onBusyChange }) {
  const appearance = useAppearance();
  const [palette, setPalette] = useState({ ...appearance.palette }), [revision] = useState(appearance.revision);
  const [reason, setReason] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  async function save(event) {
    event.preventDefault(); setBusy(true); onBusyChange(true); setError('');
    try { const { data } = await api.put('/api/admin/appearance', { palette, revision, reason }); appearance.apply(data); onSaved(data.message); }
    catch (e) { setError(e.response?.data?.errors ? Object.values(e.response.data.errors).flat().join(' ') : e.response?.data?.message || e.message); }
    finally { setBusy(false); onBusyChange(false); }
  }
  return <form className="ho-form" onSubmit={save}>
    <p>Choose colors for the landing page, login, and all dashboards. Changes apply to everyone after saving.</p>
    {error && <p role="alert" className="ho-error">{error}</p>}
    <fieldset disabled={busy} className="palette-fields"><legend className="ho-sr-only">System colors</legend>{Object.entries(labels).map(([key, label]) => <label key={key}>{label}<input type="color" value={palette[key]} onChange={e => setPalette({ ...palette, [key]: e.target.value })} /></label>)}</fieldset>
    <div className="palette-preview" style={themeVariables(palette)} aria-label="Color preview"><header>Hanaply · Your workspace</header><section><strong>A local service request</strong><p>Preview of text, surfaces, and buttons.</p><span className="palette-sample">View request</span></section></div>
    <label>Reason<input required minLength={5} maxLength={1000} value={reason} onChange={e => setReason(e.target.value)} disabled={busy} /></label>
    <div className="ho-actions"><button type="button" className="ho-button-secondary" disabled={busy} onClick={() => setPalette({ ...defaultPalette })}>Restore default colors</button><button disabled={busy}>Save system colors</button></div>
  </form>;
}

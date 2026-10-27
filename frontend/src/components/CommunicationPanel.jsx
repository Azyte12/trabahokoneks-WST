import { useCallback, useEffect, useState } from 'react';
import api from '../api/axios';
import {StatusBadge} from './AdminVerificationPanel';

const errorMessage = e => e.response?.data?.message || e.message;
export default function CommunicationPanel({ section, role }) {
  const notifications = section === 'Notifications';
  const [data, setData] = useState(null), [page, setPage] = useState(1), [selected, setSelected] = useState('');
  const [messages, setMessages] = useState(null), [messagePage, setMessagePage] = useState(1), [body, setBody] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const load = useCallback(async () => { const response = await api.get(notifications ? '/api/notifications' : '/api/conversations', { params: { page } }); setData(response.data); }, [notifications, page]);
  const loadMessages = useCallback(async () => { if (!selected) return; const response = await api.get(`/api/requests/${selected}/messages`, { params: { page: messagePage } }); setMessages(response.data); }, [selected, messagePage]);
  useEffect(() => { load().catch(e => setError(errorMessage(e))); }, [load]);
  useEffect(() => { setMessages(null); loadMessages().catch(e => setError(errorMessage(e))); }, [loadMessages]);
  useEffect(() => { const interval = setInterval(() => { if (document.visibilityState === 'visible') Promise.all([load(), loadMessages()]).catch(() => {}); }, 15000); return () => clearInterval(interval); }, [load,loadMessages]);
  async function send(e) {
    e.preventDefault(); setBusy(true); setError('');
    try { await api.post(`/api/requests/${selected}/messages`, { body }); setBody(''); if (messagePage === 1) await loadMessages(); else setMessagePage(1); }
    catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  }
  async function markRead(id) {
    try { await api.patch(`/api/notifications/${id}/read`); await load(); } catch (e) { setError(errorMessage(e)); }
  }
  async function readAll() { try { await api.patch('/api/notifications/read-all'); await load(); } catch (e) { setError(errorMessage(e)); } }
  return <section className="ho-panel"><div className="ho-toolbar"><h2>{section}</h2><div className="ho-actions">
    <button className="ho-button-secondary" onClick={() => { setError(''); Promise.all([load(), loadMessages()]).catch(e => setError(errorMessage(e))); }}>Refresh</button>
    {notifications && <button onClick={readAll}>Mark all as read</button>}</div></div>{error && <p role="alert" className="ho-error">{error}</p>}
    <div className="ho-table-wrap"><table className="ho-data-table"><caption className="ho-sr-only">{notifications?'Account notifications':'Booking conversations'}</caption><thead><tr>{notifications?<><th scope="col">Notification</th><th scope="col">Message</th><th scope="col">Date</th><th scope="col">Status</th></>:<><th scope="col">Request</th><th scope="col">{role==='client'?'Worker':'Client'}</th><th scope="col">Job</th><th scope="col">Status</th></>}<th scope="col" className="ho-cell-actions">Action</th></tr></thead><tbody>
      {(data?.data||[]).map(row=><tr key={row.notification_id||row.request_id}>{notifications?<><td><strong>{row.title}</strong></td><td>{row.message}</td><td>{new Date(row.created_at).toLocaleString()}</td><td>{row.is_read?'Read':'Unread'}</td><td className="ho-cell-actions">{!row.is_read?<button className="ho-button-secondary" onClick={()=>markRead(row.notification_id)}>Mark read</button>:'—'}</td></>:<><td>#{row.request_id}</td><td>{role==='client'?row.worker_name:row.client_name}</td><td>{row.job_description}</td><td><StatusBadge value={row.status}/></td><td className="ho-cell-actions"><button className="ho-button-secondary" aria-label={`Open messages for request ${row.request_id}`} onClick={()=>{setSelected(String(row.request_id));setMessagePage(1);setError('');}}>Open messages</button></td></>}</tr>)}
      {data?.data?.length===0&&<tr><td colSpan={5} className="ho-table-empty">No {notifications?'notifications':'bookings'} yet.</td></tr>}
    </tbody></table></div>
    <nav className="ho-pagination" aria-label="Conversations pagination"><button className="ho-button-secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button><span>Page {page}</span><button className="ho-button-secondary" disabled={!data?.next_page_url} onClick={() => setPage(page + 1)}>Next</button></nav>
    {!notifications && selected && <section className="ho-card"><h3>Request #{selected} messages</h3>
      {[...(messages?.data || [])].reverse().map(row => <article key={row.id}><strong>{row.sender_name}</strong> <small>{new Date(row.created_at).toLocaleString()}</small><p style={{ whiteSpace: 'pre-wrap' }}>{row.body}</p></article>)}
      <div className="ho-actions"><button className="ho-button-secondary" disabled={messagePage <= 1} onClick={() => setMessagePage(messagePage - 1)}>Newer messages</button><button className="ho-button-secondary" disabled={!messages?.next_page_url} onClick={() => setMessagePage(messagePage + 1)}>Older messages</button></div>
      <form className="ho-form" onSubmit={send}><label>Message<textarea required maxLength={3000} value={body} onChange={e => setBody(e.target.value)} /></label><button disabled={busy || !body.trim()}>Send message</button></form>
    </section>}
  </section>;
}

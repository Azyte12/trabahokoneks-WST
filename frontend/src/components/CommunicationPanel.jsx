import { useCallback, useEffect, useRef, useState } from 'react';
import api from '../api/axios';
import {StatusBadge} from './AdminVerificationPanel';
import LoadingSkeleton, { SkeletonTableRows } from './LoadingSkeleton';

const errorMessage = e => e.response?.data?.message || e.message;
const dateLabel = value => value ? new Date(value.includes('T') ? value : value.replace(' ', 'T') + 'Z').toLocaleString('en-PH', {timeZone:'Asia/Manila'}) : '—';

function MessageThread({ booking, body, sending, onSending, onDraft, onSent, onRead, onClose, refresh }) {
  const requestId = booking.request_id;
  const [page, setPage] = useState(1), [result, setResult] = useState(null), [loading, setLoading] = useState(true);
  const [error, setError] = useState(''), [notice, setNotice] = useState('');
  const mounted = useRef(false), version = useRef(0), controller = useRef(null), inFlight = useRef(false);
  const heading = useRef(null);
  useEffect(()=>{heading.current?.focus();},[]);
  const messages = result?.page === page ? result.data : null;
  const load = useCallback(async (background=false) => {
    if (!mounted.current) return;
    const current = ++version.current;
    controller.current?.abort();
    const request = new AbortController(); controller.current = request;
    if (!background) setLoading(true);
    try {
      const {data} = await api.get(`/api/requests/${requestId}/messages`, {signal:request.signal, params:{page}});
      if (!mounted.current || request.signal.aborted || current !== version.current) return;
      setResult({page,data}); setError('');
      if (page === 1 && data.read_through_notification_id > 0 && document.visibilityState === 'visible') {
        await api.patch(`/api/requests/${requestId}/messages/read`, {through_notification_id:data.read_through_notification_id});
        if (mounted.current && current === version.current) onRead();
      }
    } catch (e) { if (mounted.current && !request.signal.aborted && current === version.current) setError(errorMessage(e)); }
    finally { if (mounted.current && current === version.current) setLoading(false); }
  }, [requestId,page,onRead]);
  useEffect(() => {
    mounted.current = true; load();
    const poll = () => { if (document.visibilityState === 'visible') load(true); };
    const interval = setInterval(poll,15000); window.addEventListener('focus',poll);
    return () => { mounted.current = false; ++version.current; controller.current?.abort(); clearInterval(interval); window.removeEventListener('focus',poll); };
  }, [load,refresh]);
  async function send(e) {
    e.preventDefault();
    if (inFlight.current || sending || !body.trim() || !messages) return;
    inFlight.current = true; onSending(requestId,true); setError(''); setNotice('');
    const draft = body;
    try {
      await api.post(`/api/requests/${requestId}/messages`, {body:draft.trim()});
      onSent(requestId,draft);
      if (!mounted.current) return;
      setNotice('Message sent.');
      if (page !== 1) setPage(1);
    } catch (e) { if (mounted.current) setError(errorMessage(e)); }
    finally { inFlight.current = false; onSending(requestId,false); }
  }
  return <section className="ho-card ho-message-thread" aria-label={`Messages for request ${requestId}`}>
    <div className="ho-toolbar"><h3 tabIndex={-1} ref={heading}>Request #{requestId} messages</h3><button className="ho-button-secondary" onClick={onClose}>Close conversation</button></div>
    <p className="ho-muted">{booking.client_name} · {booking.worker_name} · {booking.job_description}</p>
    {error && <p role="alert" className="ho-error">{error}</p>}{notice && <p role="status" className="ho-success">{notice}</p>}
    {loading && !messages && <LoadingSkeleton variant="messages" label="Loading messages…" />}
    <div className="ho-message-history" aria-live="polite">
      {[...(messages?.data || [])].reverse().map(row => <article className="ho-message" key={row.id}><strong>{row.sender_name}</strong> <time>{dateLabel(row.created_at)}</time><p className="ho-message-body">{row.body}</p></article>)}
      {messages?.data?.length === 0 && <p>No messages yet. Start the conversation below.</p>}
    </div>
    <nav className="ho-pagination" aria-label="Message history pagination"><button className="ho-button-secondary" disabled={page<=1 || loading || sending} onClick={()=>setPage(page-1)}>Newer messages</button><span>Page {page} of {messages?.last_page || page}</span><button className="ho-button-secondary" disabled={!messages?.next_page_url || loading || sending} onClick={()=>setPage(page+1)}>Older messages</button></nav>
    <form className="ho-form ho-message-composer" onSubmit={send}><label>Message<textarea required maxLength={3000} placeholder="Write your message…" disabled={sending} value={body} onChange={e=>onDraft(requestId,e.target.value)}/></label><button disabled={sending || loading || !messages || !body.trim()}>{sending?'Sending…':'Send message'}</button></form>
  </section>;
}

export default function CommunicationPanel({ section, role }) {
  const notifications = section === 'Notifications';
  const [result,setResult] = useState(null), [page,setPage] = useState(1), [selected,setSelected] = useState(null);
  const [drafts,setDrafts] = useState({}), [refresh,setRefresh] = useState(0), [loading,setLoading] = useState(true);
  const [pendingSends,setPendingSends] = useState({}), [revisions,setRevisions] = useState({});
  const [busy,setBusy] = useState(false), [error,setError] = useState('');
  const mounted = useRef(false), version = useRef(0), controller = useRef(null), mutation = useRef(false);
  const key = `${notifications}:${page}`, activeKey = useRef(key); activeKey.current = key;
  const data = result?.key === key ? result.data : null;
  const load = useCallback(async (background=false) => {
    if (!mounted.current || activeKey.current !== key) return;
    const current = ++version.current;
    controller.current?.abort();
    const request = new AbortController(); controller.current = request;
    if (!background) setLoading(true);
    try {
      const response = await api.get(notifications?'/api/notifications':'/api/conversations',{signal:request.signal,params:{page}});
      if (!mounted.current || request.signal.aborted || current !== version.current || activeKey.current !== key) return;
      setResult({key,data:response.data}); setError('');
    } catch (e) { if (mounted.current && !request.signal.aborted && current === version.current && activeKey.current === key) setError(errorMessage(e)); }
    finally { if (mounted.current && current === version.current && activeKey.current === key) setLoading(false); }
  }, [notifications,page,key]);
  useEffect(() => {
    mounted.current = true; load();
    const poll = () => { if (document.visibilityState === 'visible') load(true); };
    const interval = setInterval(poll,15000); window.addEventListener('focus',poll);
    return () => { mounted.current = false; ++version.current; controller.current?.abort(); clearInterval(interval); window.removeEventListener('focus',poll); };
  }, [load]);
  const refreshInbox = useCallback(()=>load(true),[load]);
  const trackSending = useCallback((requestId,value)=>{
    if (mounted.current) setPendingSends(current=>({...current,[requestId]:value}));
  },[]);
  const sent = useCallback((requestId,draft) => {
    if (!mounted.current) return;
    setDrafts(current=>current[requestId]===draft?{...current,[requestId]:''}:current);
    setRevisions(current=>({...current,[requestId]:(current[requestId]||0)+1}));
    load(true);
  }, [load]);
  async function markRead(url) {
    if (mutation.current) return;
    mutation.current = true; setBusy(true); setError('');
    try { await api.patch(url); if (mounted.current && activeKey.current === key) await load(true); }
    catch (e) { if (mounted.current && activeKey.current === key) setError(errorMessage(e)); }
    finally { mutation.current = false; if (mounted.current) setBusy(false); }
  }
  return <section className={`ho-panel ${notifications?'':'ho-inbox'} ${!notifications&&selected?'ho-inbox-selected':''}`}><div className="ho-toolbar"><h2>{section}</h2><div className="ho-actions">
    <button className="ho-button-secondary" disabled={loading||busy} onClick={()=>{load();setRefresh(value=>value+1);}}>Refresh</button>
    {notifications && <button disabled={loading||busy||data?.unread_count===0} onClick={()=>markRead('/api/notifications/read-all')}>Mark all as read</button>}</div></div>{error && <p role="alert" className="ho-error">{error}</p>}
    {notifications && data?.unread_count != null && <p role="status">{data.unread_count} unread notifications</p>}
    {!notifications && !selected && <p className="ho-muted">Choose a booking below to read or send messages. Conversations become available after you make a service request.</p>}
    {!notifications && selected && <MessageThread key={selected.request_id} booking={selected} body={drafts[selected.request_id]||''} sending={Boolean(pendingSends[selected.request_id])} onSending={trackSending} onDraft={(id,value)=>setDrafts(current=>({...current,[id]:value}))} onSent={sent} onRead={refreshInbox} onClose={()=>setSelected(null)} refresh={`${refresh}:${revisions[selected.request_id]||0}`}/>}
    <div className="ho-table-wrap ho-inbox-list"><table className="ho-data-table"><caption className="ho-sr-only">{notifications?'Account notifications':'Booking conversations'}</caption><thead><tr>{notifications?<><th scope="col">Notification</th><th scope="col">Message</th><th scope="col">Date</th><th scope="col">Status</th></>:<><th scope="col">Request</th><th scope="col">{role==='client'?'Worker':'Client'}</th><th scope="col">Job</th><th scope="col">Latest message</th><th scope="col">Unread</th><th scope="col">Last activity</th><th scope="col">Status</th></>}<th scope="col" className="ho-cell-actions">Action</th></tr></thead><tbody>
      {(data?.data||[]).map(row=><tr key={row.notification_id||row.request_id}>{notifications?<><td><strong>{row.title}</strong></td><td>{row.message}</td><td>{dateLabel(row.created_at)}</td><td>{row.is_read?'Read':'Unread'}</td><td className="ho-cell-actions">{!row.is_read?<button className="ho-button-secondary" disabled={busy} onClick={()=>markRead(`/api/notifications/${row.notification_id}/read`)}>Mark read</button>:'—'}</td></>:<><td>#{row.request_id}</td><td>{role==='client'?row.worker_name:row.client_name}</td><td>{row.job_description}</td><td><span className="ho-message-preview">{row.last_message?.slice(0,120)||'No messages yet'}</span></td><td>{Number(row.unread_count)>0?<span className="ho-unread-count">{row.unread_count} unread</span>:'—'}</td><td>{dateLabel(row.last_activity_at)}</td><td><StatusBadge value={row.status}/></td><td className="ho-cell-actions"><button className="ho-button-secondary" aria-label={`Open messages for request ${row.request_id}`} onClick={()=>setSelected(row)}>Open messages</button></td></>}</tr>)}
      {!data&&(loading?<SkeletonTableRows columns={notifications?5:8} label={notifications?'Loading notifications…':'Loading conversations…'} />:<tr><td colSpan={notifications?5:8} className="ho-table-empty">Unable to load records. Use Refresh to try again.</td></tr>)}
      {data?.data?.length===0&&<tr><td colSpan={notifications?5:8} className="ho-table-empty">No {notifications?'notifications':'bookings'} yet.</td></tr>}
    </tbody></table></div>
    <nav className="ho-pagination" aria-label={notifications?'Notifications pagination':'Conversations pagination'}><span>{data?.from||0}–{data?.to||0} of {data?.total||0}</span><button className="ho-button-secondary" disabled={page<=1||loading||busy} onClick={()=>{setPage(page-1);setSelected(null);}}>Previous</button><span>Page {page} of {data?.last_page||page}</span><button className="ho-button-secondary" disabled={!data?.next_page_url||loading||busy} onClick={()=>{setPage(page+1);setSelected(null);}}>Next</button></nav>
  </section>;
}

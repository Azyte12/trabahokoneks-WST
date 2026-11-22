import { useCallback, useEffect, useRef, useState } from 'react';
import api from '../api/axios';
import OperationsPanel from './OperationsPanel';
import LoadingSkeleton from './LoadingSkeleton';

export default function PortalOverview({ role, navigate }) {
  const [data, setData] = useState(null), [error, setError] = useState('');
  const version = useRef(0);
  const refresh=useCallback(async(signal)=>{const current=++version.current;try{const response=await api.get('/api/portal/overview',{signal});if(!signal?.aborted&&current===version.current){setData(response.data);setError('');}}catch(e){if(!signal?.aborted&&current===version.current)setError(e.response?.data?.message||e.message);}},[]);
  useEffect(()=>{const controller=new AbortController();refresh(controller.signal);const update=()=>{if(document.visibilityState==='visible')refresh(controller.signal);};const interval=setInterval(update,10000);window.addEventListener('focus',update);return()=>{controller.abort();clearInterval(interval);window.removeEventListener('focus',update);};},[refresh]);
  return <div className="hp-dashboard"><div className="hp-row"><h1 className="hp-title">{data ? `Welcome, ${data.name}` : 'Your dashboard'}</h1><button className="hp-button ghost" onClick={()=>refresh()}>Refresh dashboard</button></div>
    {error && <p role="alert">{error}</p>}{!data && !error && <LoadingSkeleton variant="dashboard" label="Loading dashboard…" showHeading={false} />}
    {data && <><div className="hp-grid4">{[
      ['Pending requests', data.counts.Pending || 0], ['Active jobs', Number(data.counts.Accepted || 0) + Number(data.counts['In Progress'] || 0)],
      ['Completed jobs', data.counts.Completed || 0],
      role === 'admin'
        ? ['Subscription revenue', `PHP ${Number(data.subscription_revenue ?? 0).toLocaleString('en-PH', { minimumFractionDigits: 2 })}`]
        : ['Current plan', `${data.subscription_label || 'Free Plan'}${data.monthly_jobs_limit != null ? ` (${data.monthly_jobs_used ?? 0}/${data.monthly_jobs_limit} jobs)` : ' (Unlimited)'}`],
    ].map(([label, value]) => <div className="hp-card" key={label}><div className="hp-kpi-label">{label}</div><div className="hp-kpi-value">{value}</div></div>)}</div>
      {role==='worker'&&<OperationsPanel role="worker" section="Job requests" preview onChanged={()=>refresh()} onViewAll={()=>navigate('/worker/job-requests')}/>}
      {role === 'worker' ? <section className="hp-card"><h2>Profile and bookings</h2><p>Profile verification: {data.worker.verification_status === 'Pending' ? 'Awaiting Admin review' : data.worker.verification_status} · {data.worker.is_available ? 'Accepting bookings' : 'Unavailable'}</p>{data.worker.verification_status !== 'Verified' && <p>Complete your service profile and upload identification for Admin approval before accepting bookings.</p>}<button className="hp-button" onClick={() => navigate('/worker/profile-services')}>Complete profile and manage availability</button></section> :
        <section className="hp-card"><h2>Admin review</h2><p>{data.pending_workers} Workers awaiting verification · {data.open_reports} open reports</p><div className="hp-actions"><button className="hp-button" onClick={() => navigate('/admin/verification')}>Review applications</button></div></section>}
      <section className="hp-card"><h2>Notifications</h2><p>{data.unread_notifications} unread notifications</p><button className="hp-button" onClick={() => navigate(`/${role}/notifications`)}>Open notifications</button></section>
    </>}
  </div>;
}

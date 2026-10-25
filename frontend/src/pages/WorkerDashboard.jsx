import OperationsPanel from '../components/OperationsPanel';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import api from '../api/axios';
import './PortalShared.css';

// Route-driven sections. Non-dashboard sections are UI placeholders until APIs exist.
function SectionPreview({ title, role, onBack }) {
  return <section className="hp-card" style={{ marginTop: 18, maxWidth: 800 }}>
    <div className="hp-eyebrow">{role.toUpperCase()} WORKSPACE</div>
    <h2 className="hp-title" style={{ marginTop: 8 }}>{title}</h2>
    <p className="hp-subtitle">This page is now reachable through React Router. Its full interface and Laravel API integration will be implemented in the next phase.</p>
    <p className="hp-banner">No live records are being displayed or modified here.</p>
    <button className="hp-button" onClick={onBack}>← Back to dashboard</button>
  </section>;
}


const schedule = [
  {time:'9:00',name:'Tap replacement',person:'Sarah Cole',status:'COMPLETED'},
  {time:'11:30',name:'Hot water service',person:'James Bennett',status:'ACTIVE'},
  {time:'2:30',name:'Available window',person:'Open for bookings',status:'OPEN'},
  {time:'4:00',name:'Bathroom inspection',person:'Mina Patel',status:'BOOKED'},
];
const statuses = ['Accepted','En route','On site','Work underway','Completed'];
function Pill({children,tone=''}){return <span className={'hp-pill '+tone}>{children}</span>}
export default function WorkerDashboard(){
  const navigate=useNavigate();
  const { section: routeSection } = useParams();
  const section = routeSection ? ({'job-requests':'Job requests','active-jobs':'Active jobs','calendar':'Calendar','earnings':'Earnings','reviews':'Reviews','profile-services':'Profile & services'}[routeSection] || 'Dashboard') : 'Dashboard';
  const [available,setAvailable]=useState(true);
  const [request,setRequest]=useState('pending');
  const [jobDone,setJobDone]=useState(false);
  const [note,setNote]=useState('');
  const [showNote,setShowNote]=useState(false);
  const [notice,setNotice]=useState('');
  const navigation=['Dashboard','Job requests','Active jobs','Calendar','Earnings','Reviews','Profile & services'];
  async function logout(){try{await api.get('/sanctum/csrf-cookie');await api.post('/logout');navigate('/login',{replace:true});}catch(e){setNotice(e.response?.data?.message||'Logout failed.')}}
  function select(item){const slug={'Dashboard':'dashboard','Job requests':'job-requests','Active jobs':'active-jobs','Calendar':'calendar','Earnings':'earnings','Reviews':'reviews','Profile & services':'profile-services'}[item] || 'dashboard'; navigate(`/worker/${slug}`);setNotice('')}
  return <div className="hp-shell">
    <header className="hp-top"><div className="hp-brand"><span className="hp-brand-icon">⚒</span><div>Hanaply<small>SERVICE NETWORK</small></div></div><div className="hp-breadcrumb hp-muted">Bongabong, Oriental Mindoro　/　Worker dashboard</div><div className="hp-headright"><span className="hp-muted">Worker portal</span><span className="hp-avatar">WK</span><button className="hp-button ghost" onClick={logout}>Logout</button></div></header>
    <div className="hp-body"><aside className="hp-side"><div className="hp-side-label">WORKER WORKSPACE</div>{navigation.map((item,i)=><button key={item} className={'hp-navbtn '+(section===item?'active':'')} onClick={()=>select(item)}>{['▦','▤','▣','▦','＄','☆','◇'][i]}　{item}</button>)}<div className="hp-sidehelp">ⓘ　Need help?<p>Safety line and job support are available 24/7.</p><span>Contact support →</span></div></aside>
    <main className="hp-main">
      {section !== "Dashboard" ? <OperationsPanel role="worker" section={section} /> : <>
      <div className="hp-row"><div><h1 className="hp-title">Good morning, Worker</h1><p className="hp-subtitle">Your work overview and incoming requests.</p></div><label className="hp-muted-note"><input type="checkbox" checked={available} onChange={e=>setAvailable(e.target.checked)}/> <strong>{available?'ACTIVE & AVAILABLE':'CURRENTLY UNAVAILABLE'}</strong><div style={{fontSize:11}}>Demo visibility setting</div></label></div>
      <div className="hp-banner">Demo dashboard: earnings, requests, schedule, and ratings below are illustrative, not loaded from your database. Accept/reject and completion actions change this page only.</div>
      {notice&&<p role="status" className="hp-muted-note">{notice}</p>}
      <div className="hp-grid4">{[['Today’s earnings','$438','+$86 vs avg'],['New requests',request==='pending'?'3':'2','1 urgent'],['Active jobs',jobDone?'0':'1','On schedule'],['This week','12 jobs','92% accepted']].map(([a,b,c])=><div className="hp-card" key={a}><div className="hp-kpi-label">{a}</div><div className="hp-kpi-value">{b}</div><div className="hp-kpi-foot">{c}</div></div>)}</div>
      <div className="hp-two"><div className="hp-stack"><div className="hp-row"><div><h2 className="hp-section-title">Incoming request</h2><span className="hp-mini">Highest priority request</span></div><button className="hp-button link" onClick={()=>select('Job requests')}>View all requests →</button></div>
      {request==='pending'?<section className="hp-card hp-worker-urgent"><div className="hp-row"><div className="hp-flex"><span className="hp-initials">EM</span><div><strong>Elena Morris</strong><div className="hp-mini">4.9 rating · 7 completed bookings</div></div></div><Pill tone="amber">● NEW REQUEST</Pill></div><div className="hp-worker-urgent-text"><b style={{color:'#a75b00',fontSize:11}}>URGENT PLUMBING REPAIR</b><p style={{margin:'7px 0 0'}}>Kitchen sink pipe is leaking below the cabinet. Water has been isolated, but the compression fitting likely needs replacement.</p></div><div className="hp-row hp-muted" style={{fontSize:12}}><span>⌖ 18 Canning St, Carlton</span><span>◷ Today · 1:30–2:30 PM</span><span>◉ $165–$220 · 1.5 hrs</span></div><div className="hp-row" style={{marginTop:16}}><span className="hp-mini">⌁ 3.1 km away · 14 min drive (mockup)</span><div className="hp-actions"><button className="hp-button danger" onClick={()=>setRequest('rejected')}>✕ Reject</button><button className="hp-button" onClick={()=>setRequest('accepted')}>✓ Accept</button></div></div></section>:<section className="hp-card hp-muted-note" role="status">Demo request {request}. No change has been sent to Laravel. Refresh to restore the sample.</section>}
      <section className="hp-card"><div className="hp-row"><span className="hp-mini">JOB #LW-2841　<Pill tone={jobDone?'':'blue'}>{jobDone?'COMPLETED':'IN PROGRESS'}</Pill></span><span className="hp-mini">◷ 01:18:34 (sample)</span></div><h3 style={{fontWeight:500,fontSize:17}}>Hot water system service</h3><div className="hp-listrow" style={{background:'#f6f8f9',padding:12,borderRadius:9}}><div className="hp-flex"><span className="hp-initials">JB</span><div><b>James Bennett</b><div className="hp-mini">42 Richardson St, Carlton North</div></div></div><span className="hp-mini">Client contact is a mockup</span></div><div className="hp-steps">{statuses.map((s,i)=><div className="hp-step" key={s}><span className={'hp-dot '+(jobDone||i<4?'done':'')}></span><div>{s}</div></div>)}</div><div className="hp-divider"/><div className="hp-row"><div><span className="hp-mini">RUNNING TOTAL (SAMPLE)</span><div style={{fontSize:23}}>$198.00</div></div><div className="hp-actions"><button className="hp-button ghost" onClick={()=>setShowNote(true)}>✎ Add note</button><button className="hp-button" disabled={jobDone} onClick={()=>setJobDone(true)}>{jobDone?'✓ Completed':'✓ Mark as Completed'}</button></div></div>{note&&<p className="hp-muted-note">Note (local only): {note}</p>}</section></div>
      <div className="hp-stack"><section className="hp-card"><div className="hp-row"><div><h2 className="hp-section-title">Today’s schedule</h2><span className="hp-mini">Sample appointments</span></div><button className="hp-button link" onClick={()=>select('Calendar')}>Calendar</button></div>{schedule.map(row=><div className="hp-listrow" key={row.time}><div className="hp-sched-left"><span className="hp-sched-time">{row.time}</span><div className="hp-sched-job">{row.name}<div className="hp-mini">{row.person}</div></div></div><Pill tone={row.status==='ACTIVE'?'blue':row.status==='BOOKED'?'amber':row.status==='OPEN'?'grey':''}>{row.status}</Pill></div>)}</section><section className="hp-card hp-score"><b>Your service quality</b><div className="hp-mini">Last 30 completed jobs (sample)</div><div className="hp-row" style={{margin:'15px 0'}}><strong>4.92</strong><span style={{color:'#efa019'}}>★★★★★</span></div><div className="hp-divider" style={{background:'#315258'}}/><div className="hp-score-stat">{[['96%','On-time'],['8 min','Avg. response'],['24','Repeat clients']].map(([v,k])=><div key={k}><b>{v}</b><div className="hp-mini">{k}</div></div>)}</div></section></div></div>
      <p className="hp-footer-note">Hanaply • Worker portal UI demonstration</p>
      </>}
    </main></div><nav className="hp-navmobile" aria-label="Worker navigation">{['Dashboard','Job requests','Calendar','Profile & services'].map(x=><button className={section===x?'active':''} onClick={()=>select(x)} key={x}>{x}</button>)}</nav>
    {showNote&&<div className="hp-modal-backdrop"><div className="hp-modal" role="dialog" aria-modal="true" aria-label="Job note"><h3>Add a job note</h3><textarea className="hp-input" style={{width:'100%',minHeight:100}} value={note} onChange={e=>setNote(e.target.value)}/><p className="hp-mini">This note is stored in React memory only.</p><div className="hp-actions"><button className="hp-button ghost" onClick={()=>setShowNote(false)}>Cancel</button><button className="hp-button" onClick={()=>setShowNote(false)}>Save locally</button></div></div></div>}
  </div>;
}

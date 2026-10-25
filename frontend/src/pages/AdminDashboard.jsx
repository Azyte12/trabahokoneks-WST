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


const applicants=[
  {id:'WK-20847',name:'Olivia Grant',initials:'OG',trade:'Licensed Electrician',docs:4,risk:'LOW RISK',tone:'',submitted:'12 min ago'},
  {id:'WK-20842',name:'Luca Moretti',initials:'LM',trade:'Carpenter & Joiner',docs:4,risk:'LOW RISK',tone:'',submitted:'38 min ago'},
  {id:'WK-20839',name:'Mei Chen',initials:'MC',trade:'Gas Fitter',docs:3,risk:'NEEDS REVIEW',tone:'amber',submitted:'1 hr ago'},
  {id:'WK-20834',name:'Aaron Brooks',initials:'AB',trade:'Roof Plumber',docs:4,risk:'ID MISMATCH',tone:'red',submitted:'2 hrs ago'},
];
const docs=[['Driver licence','Expires 14 Aug 2029 · Front & back'],['Electrical licence','VIC A-Grade · A673920'],['Police clearance','Issued 22 Sep 2026 · No findings'],['Public liability','$10M cover · Manual policy check']];
const initialAudit=[
  ['10:52:18','Ava Richardson','Approved worker account','WK-20831 · Ibrahim Haddad','All accreditation checks passed','ACCOUNT APPROVAL'],
  ['10:47:03','Noah Singh','Updated hourly base rate','Electrical · Metro North','$98.00 → $105.00','RATE CHANGE'],
  ['10:39:44','System','Flagged identity mismatch','WK-20834 · Aaron Brooks','Licence surname differs from profile','VERIFICATION'],
  ['10:31:16','Maya Foster','Rejected clearance document','WK-20822 · Theo Martin','Document older than 90 days','DOCUMENT REVIEW'],
  ['10:18:51','Ava Richardson','Reopened client dispute','JOB-2794 · R. Santos','New photo evidence received','ADMINISTRATIVE'],
];
const items=['Overview','Worker verification','Client accounts','Jobs & disputes','Rates & categories','Audit logs','System settings'];
function Pill({children,tone=''}){return <span className={'hp-pill '+tone}>{children}</span>}
export default function AdminDashboard(){
  const navigate=useNavigate();
  const { section: routeSection } = useParams();
  const section = routeSection ? ({'verification':'Worker verification','clients':'Client accounts','disputes':'Jobs & disputes','rates':'Rates & categories','audit-logs':'Audit logs','settings':'System settings'}[routeSection] || 'Overview') : 'Overview';
  const [selected,setSelected]=useState(applicants[0].id);
  const [query,setQuery]=useState('');
  const [riskOnly,setRiskOnly]=useState(false);
  const [decisions,setDecisions]=useState({});
  const [audit,setAudit]=useState(initialAudit);
  const [notice,setNotice]=useState('');
  const current=applicants.find(a=>a.id===selected)||applicants[0];
  const filtered=applicants.filter(a=>`${a.name} ${a.trade} ${a.id}`.toLowerCase().includes(query.toLowerCase())&&(!riskOnly||a.tone));
  async function logout(){try{await api.get('/sanctum/csrf-cookie');await api.post('/logout');navigate('/login',{replace:true});}catch(e){setNotice(e.response?.data?.message||'Logout failed.')}}
  function choose(item){const slug={'Overview':'dashboard','Worker verification':'verification','Client accounts':'clients','Jobs & disputes':'disputes','Rates & categories':'rates','Audit logs':'audit-logs','System settings':'settings'}[item] || 'dashboard';navigate(`/admin/${slug}`);setNotice('')}
  function decide(result){setDecisions(old=>({...old,[selected]:result}));setAudit(old=>[[new Date().toLocaleTimeString(),'Current admin',result==='approved'?'Approved worker profile (DEMO)':'Rejected worker profile (DEMO)',`${selected} · ${current.name}`,'Browser-only change; not sent to Laravel','DEMO DECISION'],...old]);setNotice(`${current.name} marked ${result} in this demo only. No database changes were made.`)}
  function exportCsv(){const cells=[['Time','Administrator','Action','Target','Details','Category'],...audit];const csv=cells.map(row=>row.map(v=>'"'+String(v).replace(/"/g,'""')+'"').join(',')).join('\r\n');const blob=new Blob([csv],{type:'text/csv;charset=utf-8'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='hanaply-demo-audit.csv';a.click();URL.revokeObjectURL(url)}
  return <div className="hp-shell"><header className="hp-top"><div className="hp-brand"><span className="hp-brand-icon">⚒</span><div>Hanaply<small>SERVICE NETWORK</small></div></div><div className="hp-breadcrumb hp-muted">Bongabong, Oriental Mindoro　/　Network operations</div><div className="hp-headright"><span className="hp-muted">Admin portal</span><span className="hp-avatar">AD</span><button className="hp-button ghost" onClick={logout}>Logout</button></div></header>
  <div className="hp-body"><aside className="hp-side"><div className="hp-side-label">ADMINISTRATION</div>{items.map((item,i)=><button key={item} className={'hp-navbtn '+(section===item?'active':'')} onClick={()=>choose(item)}>{['▦','♧','♙','⚒','⚙','▤','⚙'][i]}　{item}</button>)}<div className="hp-sidehelp">ⓘ　Need help?<p>Platform operations support and audit documentation.</p><span>Contact support →</span></div></aside>
  <main className="hp-main">{section !== "Overview" ? <OperationsPanel role="admin" section={section} /> : <><div className="hp-row"><div><div className="hp-eyebrow">Network operations</div><h1 className="hp-title">Worker verification & system control</h1><p className="hp-subtitle">Review accreditation, monitor account health and trace administrative activity.</p></div><Pill>● System status: demo</Pill></div>
  <div className="hp-banner">All profiles, document statuses, and audit records shown here are illustrative Figma-based data. Approve/Reject buttons update only this browser page; no real verification or database write occurs.</div>
  {notice&&<p className="hp-muted-note" role="status">{notice}</p>}
  <div className="hp-grid4">{[['Pending applications','12','4 ready now'],['Verified workers','1,284','+28 this month'],['Expiring documents','17','Within 30 days'],['Open disputes','3','1 high priority']].map(([n,v,h])=><div className="hp-card" key={n}><div className="hp-kpi-label">{n}</div><div className="hp-kpi-value">{v}</div><span className="hp-kpi-foot">{h}</span></div>)}</div>
  <div className="hp-two"><section className="hp-card" style={{padding:0,overflow:'hidden'}}><div style={{padding:'16px 16px 12px'}} className="hp-row"><div><h2 className="hp-section-title">Accreditation queue</h2><span className="hp-mini">Select an application to preview its documents</span></div><div className="hp-flex"><input className="hp-input" aria-label="Search applicant" placeholder="Search applicant" value={query} onChange={e=>setQuery(e.target.value)} style={{width:175}}/><button className="hp-button ghost" onClick={()=>setRiskOnly(v=>!v)}>{riskOnly?'Show all':'Needs review'}</button></div></div><div className="hp-tablewrap"><table className="hp-table"><thead><tr><th>Applicant</th><th>Trade</th><th>Documents</th><th>Submitted</th><th>Risk status</th><th>Actions</th></tr></thead><tbody>{filtered.map(a=><tr key={a.id} className={selected===a.id?'hp-selected':''}><td><b>{a.name}</b><div className="hp-mini">{a.id}</div></td><td>{a.trade}</td><td><b>{a.docs} of 4</b><div className="hp-mini">uploaded</div></td><td>{a.submitted}</td><td><Pill tone={a.tone}>{a.risk}</Pill></td><td><button className="hp-button ghost" onClick={()=>setSelected(a.id)}>{selected===a.id?'Inspecting':'Inspect'}</button></td></tr>)}</tbody></table></div>{filtered.length===0&&<p style={{padding:'10px 16px'}}>No matching demo applicants.</p>}<p className="hp-mini" style={{padding:'0 16px 14px'}}>Showing {filtered.length} of {applicants.length} sample profiles</p></section>
  <section className="hp-card"><div className="hp-row"><div className="hp-flex"><span className="hp-initials">{current.initials}</span><div><b>{current.name}</b><div className="hp-mini">{current.id} · {current.trade}</div></div></div><Pill tone={current.tone}>{current.risk}</Pill></div><div className="hp-statusbar" style={{margin:'15px 0'}}>♢ Identity match 98.7% (sample)</div>{docs.map(([title,description],i)=><div className="hp-listrow hp-document" key={title}><div><strong>{title}</strong><div className="hp-mini">{description}</div></div><span aria-label={i===3?'Requires review':'Sample verified'}>{i===3?'⚠':'✓'}</span></div>)}<p className="hp-mini">Document details are mockup samples; actual files are not available here.</p>{decisions[selected]&&<p className="hp-muted-note">Demo decision: {decisions[selected]}</p>}<div className="hp-actions"><button className="hp-button danger" onClick={()=>decide('rejected')}>✕ Reject</button><button className="hp-button" onClick={()=>decide('approved')}>✓ Approve profile</button></div></section></div>
  <section className="hp-card" style={{marginTop:15,padding:0,overflow:'hidden'}}><div className="hp-row" style={{padding:'16px'}}><div><h2 className="hp-section-title">System audit trail <Pill>● DEMO</Pill></h2><span className="hp-mini">Local sample records, not a live audit stream</span></div><button className="hp-button ghost" onClick={exportCsv}>↓ Export CSV</button></div><div className="hp-tablewrap"><table className="hp-table"><thead><tr><th>Time</th><th>Administrator</th><th>Action</th><th>Target</th><th>Details</th><th>Category</th></tr></thead><tbody>{audit.map((row,i)=><tr key={i}>{row.map((cell,j)=><td key={j}>{j===5?<Pill tone={cell==='DEMO DECISION'?'amber':'grey'}>{cell}</Pill>:cell}</td>)}</tr>)}</tbody></table></div></section><p className="hp-footer-note">Hanaply • Admin portal UI demonstration</p></>}</main></div><nav className="hp-navmobile" aria-label="Admin navigation">{['Overview','Worker verification','Audit logs','System settings'].map(x=><button key={x} className={section===x?'active':''} onClick={()=>choose(x)}>{x}</button>)}</nav></div>;
}

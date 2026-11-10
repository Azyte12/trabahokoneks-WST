import { useContext, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import OperationsPanel from './OperationsPanel';
import PortalOverview from './PortalOverview';
import { SessionUserContext } from './ProtectedRoute';
import api from '../api/axios';
import ProfileAvatar from './ProfileAvatar';
import BrandLogo from './BrandLogo';
import useConfirmation from './useConfirmation';
import InstallAppButton from './InstallAppButton';
import '../pages/PortalShared.css';

const navigation = {
  worker: [['dashboard', 'Dashboard'], ['job-requests', 'Job requests'], ['active-jobs', 'Active jobs'], ['calendar', 'Calendar'], ['earnings', 'Earnings'], ['reviews', 'Reviews'], ['profile-services', 'Profile & services'], ['messages', 'Messages'], ['notifications', 'Notifications'], ['support', 'Support'], ['settings', 'Settings']],
  admin: [['dashboard', 'Overview'], ['verification', 'Worker verification'], ['workers', 'Worker accounts'], ['clients', 'Client accounts'], ['disputes', 'Jobs & disputes'], ['payments', 'Payments'], ['payouts', 'Payouts'], ['rates', 'Rates & categories'], ['audit-logs', 'Audit logs'], ['notifications', 'Notifications'], ['settings', 'System settings']],
};
export default function PortalDashboard({ role }) {
  const navigate = useNavigate(), { section = 'dashboard' } = useParams();
  const [error, setError] = useState('');
  const {confirm,confirmation} = useConfirmation();
  const user=useContext(SessionUserContext);
  const title = navigation[role].find(([slug]) => slug === section)?.[1];
  async function logout() {
    if (!await confirm({title:'Log out of Hanaply?',message:'You will need to sign in again to access your workspace.',label:'Yes, log out',cancelLabel:'Stay signed in'})) return;
    try { await api.get('/sanctum/csrf-cookie'); await api.post('/logout'); navigate('/login', { replace: true }); }
    catch (e) { setError(e.response?.data?.message || 'Logout failed.'); }
  }
  if(role==='admin'&&section==='documents')return <Navigate to="/admin/verification" replace/>;
  return <div className="hp-shell">
    <header className="hp-top"><div className="hp-brand"><BrandLogo /><div>Hanaply<small>SERVICE NETWORK</small></div></div><div className="hp-breadcrumb hp-muted">Bongabong, Oriental Mindoro / {role === 'worker' ? 'Worker workspace' : 'Network operations'}</div><div className="hp-headright"><button className="profile-avatar-link" aria-label="Open account settings" onClick={() => navigate(`/${role}/settings`)}><ProfileAvatar user={user} /></button><span className="hp-muted">{user?.full_name && <strong>{user.full_name} · </strong>}{role === 'worker' ? 'Worker' : 'Admin'} portal</span><button className="hp-button ghost" onClick={logout}>Logout</button></div></header>
    <div className="hp-body"><aside className="hp-side"><div className="hp-side-label">{role === 'worker' ? 'WORKER WORKSPACE' : 'ADMINISTRATION'}</div>{navigation[role].map(([slug, label]) => <button key={slug} className={`hp-navbtn ${section === slug ? 'active' : ''}`} onClick={() => navigate(`/${role}/${slug}`)}>{label}</button>)}</aside>
      <main className="hp-main">{error && <p role="alert">{error}</p>}{section === 'dashboard' ? <PortalOverview role={role} navigate={navigate} /> : title ? <OperationsPanel key={section} role={role} section={title} /> : <p>Page not found.</p>}<div className="hp-install"><InstallAppButton /></div></main>
    </div><nav className="hp-navmobile" aria-label={`${role} navigation`}>{navigation[role].map(([slug, label]) => <button key={slug} className={section === slug ? 'active' : ''} onClick={() => navigate(`/${role}/${slug}`)}>{label}</button>)}</nav>
    {confirmation}
  </div>;
}

import { useContext, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import OperationsPanel from './OperationsPanel';
import PortalOverview from './PortalOverview';
import { SessionUserContext } from './ProtectedRoute';
import api from '../api/axios';
import ProfileAvatar from './ProfileAvatar';
import BrandLogo from './BrandLogo';
import useConfirmation from './useConfirmation';
import '../pages/PortalShared.css';

const navigationGroups = {
  worker: [
    ['WORK & SCHEDULE', [
      ['dashboard', 'Dashboard', '⌂'],
      ['job-requests', 'Job requests', '▤'],
      ['active-jobs', 'Active jobs', '⚒'],
      ['calendar', 'Calendar', '◷'],
    ]],
    ['SERVICES & PLAN', [
      ['profile-services', 'Profile & services', '✦'],
      ['plan', 'Subscription plan', '★'],
      ['reviews', 'Reviews & ratings', '♡'],
    ]],
    ['COMMUNICATION & ACCOUNT', [
      ['messages', 'Messages', '◉'],
      ['notifications', 'Notifications', '♧'],
      ['settings', 'Settings', '⚙'],
      ['support', 'Support', '?'],
    ]],
  ],
  admin: [
    ['OVERVIEW & VERIFICATION', [
      ['dashboard', 'Overview', '⌂'],
      ['verification', 'Worker verification', '✓'],
    ]],
    ['ACCOUNTS & OPERATIONS', [
      ['workers', 'Worker accounts', '⚒'],
      ['clients', 'Client accounts', '◉'],
      ['disputes', 'Jobs & disputes', '▤'],
      ['subscriptions', 'Subscriptions', '★'],
      ['rates', 'Rates & categories', '✦'],
    ]],
    ['SYSTEM & LOGS', [
      ['audit-logs', 'Audit logs', '☰'],
      ['notifications', 'Notifications', '♧'],
      ['settings', 'System settings', '⚙'],
    ]],
  ],
};
const mobilePrimaryTabs = {
  worker: [
    ['dashboard', 'Dashboard', '⌂'],
    ['job-requests', 'Requests', '▤'],
    ['active-jobs', 'Active jobs', '⚒'],
  ],
  admin: [
    ['dashboard', 'Overview', '⌂'],
    ['verification', 'Verify', '✓'],
    ['disputes', 'Disputes', '▤'],
  ],
};
export default function PortalDashboard({ role }) {
  const navigate = useNavigate(), { section = 'dashboard' } = useParams();
  const [error, setError] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const {confirm,confirmation} = useConfirmation();
  const user=useContext(SessionUserContext);
  const flatNavigation = navigationGroups[role].flatMap(([, items]) => items);
  const title = flatNavigation.find(([slug]) => slug === section)?.[1];
  const primarySlugs = mobilePrimaryTabs[role].map(([slug]) => slug);
  function chooseSection(slug) {
    setMenuOpen(false);
    navigate(`/${role}/${slug}`);
  }
  async function logout() {
    setMenuOpen(false);
    if (!await confirm({title:'Log out of Hanaply?',message:'You will need to sign in again to access your workspace.',label:'Yes, log out',cancelLabel:'Stay signed in'})) return;
    try { await api.get('/sanctum/csrf-cookie'); await api.post('/logout'); navigate('/login', { replace: true }); }
    catch (e) { setError(e.response?.data?.message || 'Logout failed.'); }
  }
  if(role==='admin'&&section==='documents')return <Navigate to="/admin/verification" replace/>;
  return <div className="hp-shell">
    <header className="hp-top"><div className="hp-brand"><BrandLogo /><div>Hanaply<small>SERVICE NETWORK</small></div></div><div className="hp-breadcrumb hp-muted">Bongabong, Oriental Mindoro / {role === 'worker' ? 'Worker workspace' : 'Network operations'}</div><div className="hp-headright"><button type="button" className="hp-icon-btn" aria-label="Notifications" onClick={() => chooseSection('notifications')}>♧</button><button className="profile-avatar-link" aria-label="Open account settings" onClick={() => chooseSection('settings')}><ProfileAvatar user={user} /></button><span className="hp-muted">{user?.full_name && <strong>{user.full_name} · </strong>}{role === 'worker' ? 'Worker' : 'Admin'} portal</span><button type="button" className="hp-menu-btn" aria-label="Toggle navigation menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(v => !v)}>☰</button></div></header>
    <div className="hp-body"><aside className={`hp-side ${menuOpen ? 'hp-side-open' : ''}`}>{navigationGroups[role].map(([groupLabel, items]) => <div key={groupLabel} className="hp-nav-group"><div className="hp-side-label">{groupLabel}</div>{items.map(([slug, label, icon]) => <button key={slug} type="button" className={`hp-navbtn ${section === slug ? 'active' : ''}`} onClick={() => chooseSection(slug)}><span className="hp-nav-icon" aria-hidden="true">{icon}</span><span>{label}</span></button>)}</div>)}<button type="button" className="hp-signout" onClick={logout}>↪ Log out</button></aside>
      <main className="hp-main">{error && <p role="alert">{error}</p>}{section === 'dashboard' ? <PortalOverview role={role} navigate={navigate} /> : title ? <OperationsPanel key={section} role={role} section={title} /> : <p>Page not found.</p>}</main>
    </div><nav className="hp-navmobile" aria-label={`${role} navigation`}>{mobilePrimaryTabs[role].map(([slug, label, icon]) => <button key={slug} type="button" className={section === slug ? 'active' : ''} aria-current={section === slug ? 'page' : undefined} onClick={() => chooseSection(slug)}><span aria-hidden="true">{icon}</span><span>{label}</span></button>)}<button type="button" className={!primarySlugs.includes(section) || menuOpen ? 'active' : ''} aria-label="More navigation options" aria-expanded={menuOpen} aria-current={!primarySlugs.includes(section) ? 'page' : undefined} onClick={() => setMenuOpen(v => !v)}><span aria-hidden="true">☰</span><span>More</span></button></nav>
    {confirmation}
  </div>;
}

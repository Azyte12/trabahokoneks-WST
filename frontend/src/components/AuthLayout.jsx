import React from 'react';
import { Link } from 'react-router-dom';
import './Auth.css';

export default function AuthLayout({ type, children }) {
  const register = type === 'register';
  return <div className="auth-shell">
    <aside className="auth-aside">
      <Link className="auth-brand" to="/login"><span className="brand-icon">⌁</span><span><b>Hanaply</b><small>SERVICE NETWORK</small></span></Link>
      <div className="aside-body">
        <div className="eyebrow light">⌾ BONGABONG SERVICE NETWORK</div>
        <h1>{register ? 'Good work starts with a connection.' : 'Your local work. All connected.'}</h1>
        <p>{register ? 'Connect with verified professionals and local opportunities, in one trusted service network.' : 'From the first booking to the final check, keep every request, job and detail in one place.'}</p>
        <div className="trust-panel"><div className="trust-title"><b>Built on local trust</b><span className="verified">VERIFIED</span></div>
          <div className="trust-item"><span>⌂</span><div><strong>For clients</strong><small>The right skills, close to home.</small></div></div>
          <div className="trust-item"><span>⚒</span><div><strong>For workers</strong><small>Local jobs. A stronger business.</small></div></div>
          <div className="trust-item"><span>♢</span><div><strong>For administrators</strong><small>A safer, accredited network.</small></div></div>
        </div>
        <div className="aside-note">✓ &nbsp;<strong>Verified local workers</strong><small>Real credentials. Reliable local service.</small></div>
      </div>
      <small className="aside-footer">© {new Date().getFullYear()} Hanaply · Service network</small>
    </aside>
    <div className="auth-main">
      <div className="mobile-brand"><Link className="auth-brand dark" to="/login"><span className="brand-icon">⌁</span><span><b>Hanaply</b><small>SERVICE NETWORK</small></span></Link></div>
      <div className="auth-top">{register ? <>Already a member? <Link to="/login">Log in →</Link></> : <>New to the network? <Link to="/register">Create an account →</Link></>}</div>
      <div className="auth-card">{children}</div>
      <footer className="auth-bottom"><span>Need help? Contact support</span><span>Privacy · Terms</span></footer>
    </div>
  </div>;
}

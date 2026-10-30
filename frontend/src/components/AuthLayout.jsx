import React from 'react';
import { Link } from 'react-router-dom';
import './Auth.css';

export default function AuthLayout({ children }) {
  return <div className="auth-shell">
    <header className="auth-header"><Link className="auth-brand dark" to="/"><span className="brand-icon" aria-hidden="true">⌁</span><span><b>Hanaply</b><small>SERVICE NETWORK</small></span></Link><Link className="auth-home" to="/">Back to home</Link></header>
    <main className="auth-main"><div className="auth-card">{children}</div></main>
    <footer className="auth-footer">© {new Date().getFullYear()} Hanaply · Bongabong, Oriental Mindoro</footer>
  </div>;
}

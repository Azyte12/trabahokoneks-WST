import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../api/axios';
import AuthLayout from '../components/AuthLayout';

const destination = { client: '/client/dashboard', worker: '/worker/dashboard', admin: '/admin/dashboard' };
export default function Login() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  async function submit(event) {
    event.preventDefault(); setError(''); setLoading(true);
    try {
      await api.get('/sanctum/csrf-cookie');
      await api.post('/login', { email, password });
      const result = await api.get('/api/me');
      const user = result.data.user ?? result.data;
      if (!destination[user.role]) throw new Error('This account has an unsupported role.');
      navigate(destination[user.role], { replace: true });
    } catch (e) {
      setError(e.response?.data?.message || e.message || 'Unable to log in.');
    } finally { setLoading(false); }
  }
  return <AuthLayout type="login">
    <div className="eyebrow">BONGABONG SERVICE NETWORK</div>
    <h2>Welcome back</h2>
    <p className="intro">Log in to manage your bookings, jobs or network operations.</p>
    <form onSubmit={submit}>
      <label className="field">Email address<input autoComplete="email" type="email" placeholder="you@example.com" required value={email} onChange={e=>setEmail(e.target.value)} /></label>
      <label className="field">Password<div className="password-wrap"><input autoComplete="current-password" type={visible?'text':'password'} placeholder="Enter your password" required value={password} onChange={e=>setPassword(e.target.value)} /><button type="button" className="reveal" onClick={()=>setVisible(!visible)} aria-label={visible?'Hide password':'Show password'}>{visible?'Hide':'Show'}</button></div></label>
      {error && <div className="form-error" role="alert">{error}</div>}
      <button className="primary" type="submit" disabled={loading}>{loading?'Signing in…':'→  Log in'}</button>
    </form>
    <p className="form-switch">New to Hanaply? <Link to="/register">Create an account</Link></p>
    <div className="auth-info"><strong>♢ &nbsp; One login. Your workspace.</strong><p>Clients and workers use their registered email. Admins use their invited work account. Your role opens the right portal.</p></div>
  </AuthLayout>;
}

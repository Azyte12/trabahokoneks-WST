import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../api/axios';
import AuthLayout from '../components/AuthLayout';

export default function Register() {
  const navigate = useNavigate();
  const [form, setForm] = useState({ role:'client', full_name:'', email:'', contact_number:'', password:'', password_confirmation:'' });
  const [show, setShow] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  function update(e) { setForm(old=>({...old,[e.target.name]:e.target.value})); }
  async function submit(event) {
    event.preventDefault(); setError('');
    if (!agreed) return setError('Please accept the terms before registering.');
    if (form.password !== form.password_confirmation) return setError('Passwords do not match.');
    setLoading(true);
    try {
      await api.get('/sanctum/csrf-cookie');
      await api.post('/register',form);
      navigate('/login', { replace:true, state: { registered:true } });
    } catch (e) {
      const errors = e.response?.data?.errors;
      setError(errors ? Object.values(errors).flat().join(' ') : e.response?.data?.message || 'Registration failed.');
    } finally { setLoading(false); }
  }
  return <AuthLayout type="register">
    <div className="eyebrow">BONGABONG SERVICE NETWORK</div>
    <h2>Create your account</h2>
    <p className="intro">Find trusted local help or grow your trade business.</p>
    <form onSubmit={submit}>
      <div className="field-heading">I'm joining as a</div>
      <div className="role-options">
        <button type="button" className={'role-option '+(form.role==='client'?'selected':'')} aria-pressed={form.role==='client'} onClick={()=>setForm(old=>({...old,role:'client'}))}><span className="role-symbol">⌂</span><b>Client</b><small>Find skilled workers</small><span className="role-check">{form.role==='client'?'✓':'○'}</span></button>
        <button type="button" className={'role-option '+(form.role==='worker'?'selected':'')} aria-pressed={form.role==='worker'} onClick={()=>setForm(old=>({...old,role:'worker'}))}><span className="role-symbol">⚒</span><b>Worker</b><small>Offer my services</small><span className="role-check">{form.role==='worker'?'✓':'○'}</span></button>
      </div>
      <p className="fine-note">Workers complete accreditation after signup, before accepting jobs.</p>
      <label className="field">Full name<input name="full_name" autoComplete="name" placeholder="Enter your full name" required value={form.full_name} onChange={update}/></label>
      <label className="field">Email address<input name="email" autoComplete="email" type="email" placeholder="you@example.com" required value={form.email} onChange={update}/></label>
      <label className="field">Mobile number<input name="contact_number" autoComplete="tel" type="tel" placeholder="e.g. 0912 345 6789" required value={form.contact_number} onChange={update}/></label>
      <div className="password-grid"><label className="field">Password<div className="password-wrap"><input name="password" autoComplete="new-password" type={show?'text':'password'} placeholder="Create a password" required minLength={8} value={form.password} onChange={update}/><button type="button" className="reveal" onClick={()=>setShow(!show)} aria-label="Toggle password visibility">{show?'Hide':'Show'}</button></div></label><label className="field">Confirm password<input name="password_confirmation" autoComplete="new-password" type={show?'text':'password'} placeholder="Re-enter password" required minLength={8} value={form.password_confirmation} onChange={update}/></label></div>
      <p className="fine-note">Use at least 8 characters. A number and symbol are recommended.</p>
      <label className="checkbox-line"><input type="checkbox" checked={agreed} onChange={e=>setAgreed(e.target.checked)} required/> I agree to Hanaply's Terms of Service and Privacy Policy.</label>
      {error && <div className="form-error" role="alert">{error}</div>}
      <button className="primary" type="submit" disabled={loading}>{loading?'Creating account…':'→  Create account'}</button>
    </form>
    <p className="form-switch">Already have an account? <Link to="/login">Log in</Link></p>
    <div className="auth-info"><strong>♢ &nbsp; A trusted network, by design</strong><p>Client and worker accounts are open for signup. Admin access is invite-only and managed by the platform team.</p></div>
  </AuthLayout>;
}

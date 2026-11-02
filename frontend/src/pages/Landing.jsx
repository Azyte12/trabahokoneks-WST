import { Link } from 'react-router-dom';
import './Landing.css';
import BrandLogo from '../components/BrandLogo';

export default function Landing() {
  return <div className="landing-page">
    <header className="landing-header"><Link to="/" className="landing-brand"><BrandLogo />Hanaply</Link><nav aria-label="Main navigation"><a href="#how-it-works">How it works</a><Link to="/login" className="landing-login">Log in</Link></nav></header>
    <main>
      <section className="landing-hero"><div><p className="landing-eyebrow">LOCAL SKILLS. LOCAL CONNECTIONS.</p><h1>A helping hand,<br />close to home.</h1><p className="landing-intro">Find skilled workers around Bongabong, Oriental Mindoro. From household repairs to your next project, connect with the people who can help.</p><Link to="/register" className="landing-cta">Create an account <span aria-hidden="true">→</span></Link><p className="landing-note">For clients looking for help and workers ready to offer their skills.</p></div>
        <div className="landing-art" aria-hidden="true"><div className="landing-art-grid" /><div className="landing-house"><svg viewBox="0 0 320 270" fill="none"><path d="M45 128 160 32l115 96" stroke="currentColor" strokeWidth="17" strokeLinecap="round" strokeLinejoin="round"/><path d="M72 118v120h176V118" fill="var(--theme-surface)" stroke="currentColor" strokeWidth="12" strokeLinejoin="round"/><path d="M143 238v-78h38v78" fill="var(--theme-primary-soft)" stroke="currentColor" strokeWidth="9"/><path d="M96 148h25v29H96zM202 148h25v29h-25z" fill="var(--theme-accent)"/><path d="M225 80V46h22v54" stroke="currentColor" strokeWidth="12" strokeLinejoin="round"/></svg></div><div className="landing-art-label top"><span>✓</span> Skilled local workers</div><div className="landing-art-label bottom"><span>↗</span> One place for every request</div><span className="landing-art-dot" /></div>
      </section>
      <section className="landing-trades" aria-label="Local services"><span>Help for your home &amp; more</span><ul>{['Carpentry','Painting','Electrical repair','Appliance repair','Plumbing'].map(trade => <li key={trade}>{trade}</li>)}</ul></section>
      <section className="landing-steps" id="how-it-works"><p className="landing-eyebrow">HOW IT WORKS</p><h2>From finding help to getting it done.</h2><ol><li><span>01</span><h3>Find the right skills</h3><p>Browse worker profiles, services, rates, and locations.</p></li><li><span>02</span><h3>Agree on the details</h3><p>Send a request, discuss the job, and review your worker’s quote.</p></li><li><span>03</span><h3>Keep everything together</h3><p>Follow your job’s progress, send messages, and leave a review.</p></li></ol></section>
      <section className="landing-worker"><div><p className="landing-eyebrow">FOR LOCAL WORKERS</p><h2>Put your skills on the map.</h2><p>Build your service profile, submit your documents for verification, and manage local job requests in your workspace.</p></div><span aria-hidden="true">⌖</span></section>
    </main><footer className="landing-footer"><strong>Hanaply</strong><span>Connecting people and skills in Bongabong.</span><small>© {new Date().getFullYear()} Hanaply</small></footer>
  </div>;
}

import { Link } from 'react-router-dom';
import BrandLogo from '../components/BrandLogo';
import InstallAppButton from '../components/InstallAppButton';
import './Landing.css';

const services = [
  ['Carpentry', 'Build, fix & make it fit', 'hammer'],
  ['Painting', 'A fresh start for your space', 'paint'],
  ['Electrical repair', 'Help with the essentials', 'bolt'],
  ['Appliance repair', 'Get everyday life running', 'appliance'],
  ['Plumbing', 'Keep things flowing', 'water'],
];

function ServiceIcon({ name }) {
  const paths = {
    hammer: <><path d="m13 5 6 6-3 3-2-2-8 8-3-3 8-8-2-2 3-3 3 1Z" /><path d="m14 4 3-1 4 4-2 4" /></>,
    paint: <><rect x="3" y="3" width="14" height="7" rx="2" /><path d="M17 6h3v8h-8v3m-2 0h4v5h-4z" /></>,
    bolt: <path d="m14 2-10 12h7l-1 8 10-12h-7l1-8Z" />,
    appliance: <><rect x="5" y="2" width="14" height="20" rx="2" /><path d="M5 7h14m-10-3h.01M12 4h.01" /><circle cx="12" cy="14" r="4" /><path d="M8 14c2-2 4 2 8 0" /></>,
    water: <><path d="M12 2S5 10 5 15a7 7 0 0 0 14 0c0-5-7-13-7-13Z" /><path d="M9 15a3 3 0 0 0 3 3" /></>,
    pin: <><path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z" /><circle cx="12" cy="10" r="2.5" /></>,
    check: <><path d="m12 2 8 3v6c0 6-8 11-8 11S4 17 4 11V5l8-3Z" /><path d="m8 11 3 3 5-6" /></>,
    message: <><path d="M21 11a8 8 0 0 1-8 8H5l-3 3V11a9 9 0 0 1 19 0Z" /><path d="M7 10h9m-9 4h6" /></>,
  };
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name] || paths.pin}</svg>;
}

function NeighborhoodIllustration() {
  return <div className="landing-neighborhood" aria-hidden="true">
    <div className="landing-orbit" /><div className="landing-orbit landing-orbit-inner" />
    <svg className="landing-neighborhood-art" viewBox="0 0 560 490" fill="none">
      <defs><pattern id="neighborhood-dots" width="22" height="22" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1" fill="currentColor" opacity=".15" /></pattern></defs>
      <rect width="560" height="490" fill="url(#neighborhood-dots)" />
      <path d="M-30 330c100-130 167-40 244-95S310 70 600 150" className="landing-map-road" strokeWidth="42" />
      <path d="M80-30c90 120 30 192 108 275s185 30 268 270" className="landing-map-road" strokeWidth="30" />
      <path d="M-30 330c100-130 167-40 244-95S310 70 600 150M80-30c90 120 30 192 108 275s185 30 268 270" stroke="currentColor" strokeOpacity=".16" strokeWidth="2" strokeDasharray="6 9" />
      <path d="M11 435c110-110 190 15 280-52s165-44 290-70" stroke="var(--theme-accent)" strokeOpacity=".17" strokeWidth="36" />
      <g transform="translate(155 170)"><path d="m0 75 94-70 94 70v123H0Z" fill="var(--theme-surface)" /><path d="m-13 78 107-81 107 81" stroke="var(--theme-primary)" strokeWidth="12" strokeLinejoin="round" /><path d="M74 198v-70h41v70" fill="var(--theme-primary)" /><path d="M22 105h28v30H22zm116 0h28v30h-28z" fill="var(--theme-accent)" /><path d="M153 35V4h24v49" stroke="var(--theme-primary)" strokeWidth="10" strokeLinejoin="round" /></g>
      <g opacity=".7"><path d="m55 180 30-20 30 20v40H55zM375 360l35-24 35 24v42h-70z" fill="var(--theme-primary)" /><path d="M75 198h15v22H75zm326 181h17v23h-17z" fill="var(--theme-surface)" /></g>
      <g fill="var(--theme-accent)" fillOpacity=".65"><circle cx="385" cy="94" r="12" /><circle cx="415" cy="105" r="18" /><circle cx="109" cy="371" r="13" /><circle cx="90" cy="387" r="18" /></g>
    </svg>
    <div className="landing-map-pin pin-carpentry"><ServiceIcon name="hammer" /></div><div className="landing-map-pin pin-painting"><ServiceIcon name="paint" /></div><div className="landing-map-pin pin-plumbing"><ServiceIcon name="water" /></div>
    <div className="landing-location-tag"><span />Bongabong, Oriental Mindoro</div>
    <div className="landing-neighborhood-caption"><ServiceIcon name="pin" /><div><strong>Good help is closer than you think.</strong><span>Discover skills in your community.</span></div></div>
  </div>;
}

export default function Landing() {
  return <div className="landing-page">
    <a href="#main-content" className="landing-skip">Skip to content</a>
    <header className="landing-header"><Link to="/" className="landing-brand" aria-label="Hanaply home"><BrandLogo /><span>Hanaply<small>LOCAL SKILLS. REAL CONNECTIONS.</small></span></Link><nav aria-label="Main navigation"><a href="#services">Our services</a><a href="#how-it-works">How it works</a><a href="#for-workers">For workers</a><Link to="/login" className="landing-login">Log in <span aria-hidden="true">↗</span></Link></nav></header>
    <main id="main-content">
      <section className="landing-hero" aria-labelledby="landing-title">
        <div className="landing-hero-copy"><p className="landing-eyebrow"><span /> MADE FOR OUR COMMUNITY</p><h1 id="landing-title">A helping hand,<br /><em>close to home.</em></h1><p className="landing-intro">A repair that can’t wait. A project you’ve been planning. Find the local skills to make it happen, right here in Bongabong.</p><div className="landing-hero-actions"><Link to="/register" className="landing-cta" id="join">Get started <span aria-hidden="true">↗</span></Link><a href="#how-it-works" className="landing-text-link">Explore how it works <span aria-hidden="true">↓</span></a></div><div className="landing-hero-note"><span className="landing-mini-icons" aria-hidden="true"><ServiceIcon name="hammer" /><ServiceIcon name="paint" /><ServiceIcon name="water" /></span><p>For people who need a hand.<br /><strong>And the people who know how.</strong></p></div></div>
        <NeighborhoodIllustration />
        <div className="landing-hero-foot"><span>NEIGHBORS HELPING NEIGHBORS</span><span>Find skills. Make connections. Get things done.</span><a href="#services" aria-label="Explore local services">↓</a></div>
      </section>
      <section className="landing-services landing-section" id="services" aria-labelledby="services-title"><div className="landing-section-heading"><div><p className="landing-eyebrow">WHAT DO YOU NEED A HAND WITH?</p><h2 id="services-title">Everyday needs.<br />Local expertise.</h2></div><p>From a small fix to a fresh coat of paint, discover the people with the skills your home needs.</p></div><ul className="landing-service-list">{services.map(([name, description, icon]) => <li key={name}><span className="landing-service-icon"><ServiceIcon name={icon} /></span><h3>{name}</h3><p>{description}</p><span className="landing-service-line" /></li>)}</ul></section>
      <section className="landing-steps landing-section" id="how-it-works" aria-labelledby="steps-title"><div className="landing-section-heading"><div><p className="landing-eyebrow">A LITTLE LESS HASSLE</p><h2 id="steps-title">From “who can help?”<br />to a job well planned.</h2></div><p>One place to find your worker, agree on the details, and keep up with the job.</p></div><ol>{[
        ['Find your person', 'Explore the map. Compare services, profiles, and base rates to find a worker who fits your project.', 'pin'],
        ['Make a plan together', 'Send a service request, talk through what you need, and review the worker’s quote before work begins.', 'message'],
        ['Keep everything in view', 'Follow your request, stay in touch through messages, and share a review after the job is complete.', 'check'],
      ].map(([title, description, icon], index) => <li key={title}><div className="landing-step-top"><span>0{index + 1}</span><ServiceIcon name={icon} /></div><h3>{title}</h3><p>{description}</p></li>)}</ol></section>
      <section className="landing-worker" id="for-workers" aria-labelledby="worker-title"><div className="landing-worker-art" aria-hidden="true"><div className="landing-tool-ring"><ServiceIcon name="hammer" /><ServiceIcon name="paint" /><ServiceIcon name="bolt" /><ServiceIcon name="water" /></div><span className="landing-worker-word">YOUR<br /><em>SKILLS.</em><br />YOUR<br /><em>COMMUNITY.</em></span><span className="landing-worker-art-note">CRAFTED HERE. NEEDED HERE.</span></div><div className="landing-worker-copy"><p className="landing-eyebrow">GREAT AT WHAT YOU DO?</p><h2 id="worker-title">Your next opportunity<br />could be nearby.</h2><p>You’ve got the skills. Let your community find them. Create your worker profile and bring your services closer to the people who need them.</p><ul><li><span>01</span>Show your services, rates, and work area.</li><li><span>02</span>Submit your documents for administrator review.</li><li><span>03</span>Choose your availability and manage requests.</li></ul><a className="landing-text-link" href="#join">Start with a Hanaply account <span aria-hidden="true">↗</span></a></div></section>
      <section className="landing-trust landing-section" aria-labelledby="trust-title"><div><p className="landing-eyebrow">MORE CLARITY. BETTER CONNECTIONS.</p><h2 id="trust-title">Know the details.<br />Feel ready to begin.</h2></div><div className="landing-trust-list">{[
        ['Profiles with a review process', 'Worker profiles and identification documents go through administrator review before booking is enabled.', 'check'],
        ['A conversation before a commitment', 'Discuss the job and review the quote together, so you can agree on what comes next.', 'message'],
        ['Built around where you are', 'Discover workers using your selected service location and keep your search close to home.', 'pin'],
      ].map(([title, description, icon]) => <article key={title}><ServiceIcon name={icon} /><div><h3>{title}</h3><p>{description}</p></div></article>)}</div></section>
      <section className="landing-faq landing-section" aria-labelledby="faq-title"><div><p className="landing-eyebrow">A FEW THINGS TO KNOW</p><h2 id="faq-title">Before you get started.</h2></div><div>{[
        ['Where can I find workers?', 'Hanaply focuses on Bongabong, Oriental Mindoro. Set your service location to compare nearby workers and check the services they offer.'],
        ['Is the base rate the final price?', 'A base rate is a starting point. Your worker can propose a quote for the actual job, which you review and accept before work starts.'],
        ['Can I join as a worker?', 'Yes. Choose Worker when creating your account, complete your service profile, and submit your identification documents for administrator review.'],
      ].map(([question, answer]) => <details key={question}><summary>{question}<span aria-hidden="true">+</span></summary><p>{answer}</p></details>)}</div></section>
    </main><section className="landing-install" aria-label="Install Hanaply"><p>Your next helping hand, just a tap away.</p><InstallAppButton /></section><footer className="landing-footer"><Link to="/" className="landing-brand" aria-label="Hanaply home"><BrandLogo /><span>Hanaply<small>Good work starts close to home.</small></span></Link><p>Connecting people and skills<br />in Bongabong, Oriental Mindoro.</p><small>© {new Date().getFullYear()} Hanaply</small></footer>
  </div>;
}

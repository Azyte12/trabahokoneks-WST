import BrandLogo from './BrandLogo';
import './LoadingSkeleton.css';

export function SkeletonBlock({ className = '' }) {
  return <span className={`hs-block ${className}`} />;
}

const lines = (count, className = '') => Array.from({ length: count }, (_, index) => <SkeletonBlock key={index} className={className} />);

export default function LoadingSkeleton({ variant = 'table', label = 'Loading content…', showHeading = true }) {
  return <div className={`hs-loading hs-${variant}`} role="status" aria-live="polite" aria-busy="true">
    <span className="hs-sr-only">{label}</span>
    <div className="hs-shapes" aria-hidden="true">
      {variant === 'dashboard' ? <>
        {showHeading&&<div className="hs-toolbar"><SkeletonBlock className="hs-title" /><SkeletonBlock className="hs-button" /></div>}
        <div className="hs-stat-grid">{Array.from({ length: 4 }, (_, index) => <div className="hs-stat" key={index}><SkeletonBlock className="hs-short" /><SkeletonBlock className="hs-value" /></div>)}</div>
        <div className="hs-surface"><SkeletonBlock className="hs-heading" /><div className="hs-rows">{lines(4)}</div></div>
        <div className="hs-surface"><SkeletonBlock className="hs-heading" />{lines(2)}</div>
      </> : variant === 'discovery' ? <div className="hs-discovery-grid">
        <SkeletonBlock className="hs-map" />
        <div className="hs-worker-list">{Array.from({ length: 2 }, (_, index) => <div className="hs-surface" key={index}><div className="hs-worker"><SkeletonBlock className="hs-avatar" /><div>{lines(2)}</div></div>{lines(2)}<SkeletonBlock className="hs-button" /></div>)}</div>
      </div> : variant === 'profile' || variant === 'form' ? <>
        {variant === 'profile' && <SkeletonBlock className="hs-heading" />}
        <div className="hs-rows">{Array.from({ length: 4 }, (_, index) => <div className="hs-setting" key={index}><div>{lines(2)}</div><SkeletonBlock className="hs-button" /></div>)}</div>
      </> : variant === 'text' ? lines(3) : variant === 'messages' ? <>
        <div className="hs-message">{lines(3)}</div><div className="hs-message">{lines(2)}</div><SkeletonBlock className="hs-composer" />
      </> : <div className="hs-rows">{Array.from({ length: 5 }, (_, index) => <div className="hs-table-row" key={index}>{lines(4)}</div>)}</div>}
    </div>
  </div>;
}

export function SkeletonTableRows({ columns, label = 'Loading records…' }) {
  return <tr><td colSpan={columns} className="hs-table-cell"><LoadingSkeleton label={label} /></td></tr>;
}

export function PortalLoadingScreen({ portalRole = 'client' }) {
  const title = { client: 'Client', worker: 'Worker', admin: 'Admin' }[portalRole] || 'Account';
  return <div className={`hs-portal hs-portal-${portalRole}`}>
    <header className="hs-portal-header"><div className="hs-brand"><BrandLogo /><strong>Hanaply</strong></div><div aria-hidden="true"><SkeletonBlock className="hs-avatar" /></div></header>
    <div className="hs-portal-body"><aside className="hs-sidebar" aria-hidden="true">{lines(7)}</aside><main className="hs-portal-main">
      {portalRole==='client'&&<div className="hs-entry-heading" aria-hidden="true"><SkeletonBlock className="hs-title" /><SkeletonBlock className="hs-heading" /><SkeletonBlock className="hs-search" /></div>}
      <LoadingSkeleton variant={portalRole === 'client' ? 'discovery' : 'dashboard'} label={`Loading ${title} workspace…`} />
    </main></div>
    <div className="hs-mobile-nav" aria-hidden="true">{lines(4)}</div>
  </div>;
}

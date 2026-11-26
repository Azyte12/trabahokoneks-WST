import ProfileAvatar from './ProfileAvatar';
import PortalModal from './PortalModal';
import { StatusBadge } from './AdminVerificationPanel';

export const canBookWorker = worker => Boolean(Number(worker.is_available)) && worker.verification_status === 'Verified' && worker.skills?.length > 0 && Number(worker.base_rate) > 0;

export default function WorkerProfileModal({ worker, isSaved = false, onToggleSave, onClose, onBook }) {
  const bookable = canBookWorker(worker);
  return <PortalModal title={worker.full_name || 'Worker profile'} onClose={onClose} wide>
    <div className="ho-review-heading"><ProfileAvatar user={worker} large /><div><StatusBadge value={worker.verification_status || 'Pending'} /><p>{Number(worker.is_available) ? 'Accepting bookings' : 'Currently unavailable'}</p></div>{onToggleSave && <button type="button" className="ho-button-secondary" style={{marginLeft:'auto'}} onClick={onToggleSave} aria-pressed={isSaved}>{isSaved ? '♥ Saved worker' : '♡ Save worker'}</button>}</div>
    <section className="ho-review-section"><h3>About my services</h3><p className="ho-worker-bio">{worker.bio || 'This worker has not added a bio yet.'}</p></section>
    <dl className="ho-detail-grid">
      <div><dt>Services offered</dt><dd>{worker.skills?.map(skill => skill.category_name).join(', ') || 'No services listed'}</dd></div>
      <div><dt>Base rate</dt><dd>{worker.base_rate == null ? 'Not set' : `₱${Number(worker.base_rate).toLocaleString('en-PH', { minimumFractionDigits: 2 })}`}</dd></div>
      <div><dt>Experience</dt><dd>{worker.years_experience ?? 0} years</dd></div>
      <div><dt>Reviews</dt><dd>{worker.rating_avg == null ? 'Not yet rated' : `${Number(worker.rating_avg).toFixed(1)} / 5 (${worker.rating_count ?? 0} reviews)`}</dd></div>
      {worker.ml_profile && (
        <div>
          <dt>🤖 AI Sentiment &amp; Rating</dt>
          <dd>
            {worker.ml_profile.bayesian_rating} / 5 Bayesian · {worker.ml_profile.sentiment_score}% {worker.ml_profile.sentiment_label}
          </dd>
        </div>
      )}
      <div><dt>Completed jobs</dt><dd>{worker.completed_jobs ?? 0}</dd></div>
      <div><dt>Ranking score</dt><dd>{worker.verification_status !== 'Verified' || worker.ranking_score == null ? 'Awaiting Admin verification' : `${worker.ranking_score} / 100${worker.starting_rank_applied ? ' (Background check starting rank)' : ''}`}</dd></div>
      <div><dt>Service radius</dt><dd>{worker.operating_radius_km == null ? 'Not provided' : `${worker.operating_radius_km} km`}</dd></div>
      <div><dt>Distance from your search location</dt><dd>{worker.distance_km == null ? 'Unavailable' : `${worker.distance_km} km`}</dd></div>
    </dl>
    <p className="ho-muted">The base rate is a starting price. Review the worker’s quote before work begins.</p>
    <div className="ho-table-actions"><button className="ho-button-secondary" onClick={onClose}>Back to workers</button><button disabled={!bookable} onClick={() => onBook(worker)}>{bookable ? 'Book this worker' : 'Booking unavailable'}</button></div>
  </PortalModal>;
}

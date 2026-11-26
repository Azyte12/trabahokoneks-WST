import { useCallback, useEffect, useState } from 'react';
import api from '../api/axios';
import PortalModal from './PortalModal';
import {StatusBadge} from './AdminVerificationPanel';
import LoadingSkeleton from './LoadingSkeleton';

function renderStars(count) {
  const filled = Math.max(0, Math.min(5, Math.round(Number(count) || 0)));
  return '★'.repeat(filled) + '☆'.repeat(5 - filled);
}

const dateLabel = value => {
  if (!value) return 'Recently';
  const parsed = new Date(String(value).includes('T') ? value : String(value).replace(' ', 'T') + 'Z');
  return Number.isNaN(parsed.getTime()) ? String(value) : parsed.toLocaleDateString('en-PH', { year: 'numeric', month: 'short', day: 'numeric' });
};

export default function PortalRecordsPanel({ section }) {
  const isReviews = section === 'Reviews' || section === 'Reviews & ratings';
  const [data, setData] = useState(null), [jobs, setJobs] = useState(null), [page, setPage] = useState(1), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [notes, setNotes] = useState(''), [form, setForm] = useState({ request_id: '', report_category: 'Service issue', description: '' });
  const [busy,setBusy]=useState(false);
  const [starFilter, setStarFilter] = useState(0);
  const [reviewTarget,setReviewTarget]=useState(null),[decision,setDecision]=useState('Under Review'),[jobsPage,setJobsPage]=useState(1);
  const endpoint = { 'Reviews': '/api/worker/reviews', 'Reviews & ratings': '/api/worker/reviews', 'Payments': '/api/admin/records/payments', 'Client accounts': '/api/admin/records/clients', 'Rates & categories': '/api/admin/records/categories', 'Jobs & disputes': '/api/admin/records/reports', 'Support': '/api/reports' }[section];
  const load = useCallback(async () => {
    const params = { page, ...(isReviews && starFilter > 0 ? { rating: starFilter } : {}) };
    const response = await api.get(endpoint, { params });
    setData(response.data);
    if (section === 'Jobs & disputes') setJobs((await api.get('/api/admin/records/jobs', { params: { page:jobsPage } })).data);
  }, [endpoint, page, section, jobsPage, isReviews, starFilter]);
  useEffect(() => { load().catch(e => setError(e.response?.data?.message || e.message)); }, [load]);
  async function submit(e) {
    e.preventDefault(); setError('');setBusy(true);
    try { await api.post('/api/reports', form); setNotice('Report submitted. Admins can review it in Jobs & disputes.'); await load(); } catch (e) { setError(e.response?.data?.message || e.message); }finally{setBusy(false);}
  }
  async function resolve(id, status) {
    setError('');setBusy(true); try { await api.patch(`/api/admin/reports/${id}`, { report_status: status, resolution_notes: notes }); setNotice('Decision saved and reporter notified.'); await load();return true; } catch (e) { setError(e.response?.data?.message || e.message);return false; }finally{setBusy(false);}
  }
  async function cancel(id){setError('');setBusy(true);try{const {data}=await api.post(`/api/admin/requests/${id}/cancel`,{reason:notes});setNotice(data.message);await load();return true;}catch(e){setError(e.response?.data?.message||e.message);return false;}finally{setBusy(false);}}
  if(['Jobs & disputes','Payments'].includes(section))return <section className="ho-panel"><h2>{section}</h2>{error&&!reviewTarget&&<p role="alert" className="ho-error">{error}</p>}{notice&&<p role="status" className="ho-success">{notice}</p>}
    {!data&&!error&&<LoadingSkeleton label={`Loading ${section.toLowerCase()}…`} />}
    {section==='Payments'?<div className="ho-table-wrap"><table className="ho-data-table"><caption className="ho-sr-only">Payment records</caption><thead><tr><th scope="col">Payment</th><th scope="col">Request</th><th scope="col">Amount</th><th scope="col">Provider</th><th scope="col">Method</th><th scope="col">Status</th><th scope="col">Job status</th></tr></thead><tbody>
      {(data?.data||[]).map(row=><tr key={row.payment_id}><td>#{row.payment_id}</td><td>#{row.request_id}</td><td>₱{Number(row.amount).toFixed(2)}</td><td>{row.payment_provider||'—'}</td><td>{row.payment_method}</td><td><StatusBadge value={row.payment_status}/></td><td>{row.request_status}</td></tr>)}
      {data?.data?.length===0&&<tr><td colSpan={7} className="ho-table-empty">No records found.</td></tr>}
    </tbody></table></div>:<><h3>Support reports</h3><div className="ho-table-wrap"><table className="ho-data-table"><caption className="ho-sr-only">Support reports</caption><thead><tr><th scope="col">Report</th><th scope="col">Request</th><th scope="col">Reporter</th><th scope="col">Issue</th><th scope="col">Status</th><th scope="col" className="ho-cell-actions">Action</th></tr></thead><tbody>
      {(data?.data||[]).map(row=><tr key={row.report_id}><td>Report #{row.report_id}</td><td>#{row.request_id}</td><td>{row.reporter_name||`User #${row.reported_by}`}</td><td>{row.report_category}</td><td><StatusBadge value={row.report_status}/></td><td className="ho-cell-actions"><button className="ho-button-secondary" aria-label={`Review report ${row.report_id}`} onClick={()=>{setReviewTarget({kind:'report',record:row});setNotes('');setDecision(['Under Review','Resolved','Dismissed'].includes(row.report_status)?row.report_status:'Under Review');setError('');}}>Review</button></td></tr>)}
      {data?.data?.length===0&&<tr><td colSpan={6} className="ho-table-empty">No reports found.</td></tr>}
    </tbody></table></div></>}
    <nav className="ho-pagination" aria-label="Reports and payments pagination"><span>{data?.from||0}–{data?.to||0} of {data?.total||0}</span><button className="ho-button-secondary" disabled={page<=1||busy} onClick={()=>setPage(page-1)}>Previous</button><span>Page {page} of {data?.last_page||1}</span><button className="ho-button-secondary" disabled={!data?.next_page_url||busy} onClick={()=>setPage(page+1)}>Next</button></nav>
    {section==='Jobs & disputes'&&jobs&&<><h3>Service requests</h3><div className="ho-table-wrap"><table className="ho-data-table"><caption className="ho-sr-only">Service requests</caption><thead><tr><th scope="col">Request</th><th scope="col">Client</th><th scope="col">Worker</th><th scope="col">Schedule</th><th scope="col">Status</th><th scope="col">Amount</th><th scope="col" className="ho-cell-actions">Action</th></tr></thead><tbody>
      {jobs.data.map(job=><tr key={job.request_id}><td>#{job.request_id}</td><td>{job.client_name||`#${job.client_id}`}</td><td>{job.worker_name||`#${job.worker_id}`}</td><td>{new Date(job.scheduled_date.includes('T')?job.scheduled_date:job.scheduled_date.replace(' ','T')+'Z').toLocaleString()}</td><td><StatusBadge value={job.status}/></td><td>₱{Number(job.total_amount).toFixed(2)}</td><td className="ho-cell-actions">{['Pending','Accepted'].includes(job.status)?<button className="ho-button-danger" disabled={busy} onClick={()=>{setReviewTarget({kind:'job',record:job});setNotes('');setError('');}}>Cancel booking</button>:'—'}</td></tr>)}
      {!jobs.data.length&&<tr><td colSpan={7} className="ho-table-empty">No requests found.</td></tr>}
    </tbody></table></div><nav className="ho-pagination" aria-label="Service requests pagination"><span>{jobs.from||0}–{jobs.to||0} of {jobs.total||0}</span><button className="ho-button-secondary" disabled={jobsPage<=1||busy} onClick={()=>setJobsPage(jobsPage-1)}>Previous</button><span>Page {jobsPage} of {jobs.last_page||1}</span><button className="ho-button-secondary" disabled={!jobs.next_page_url||busy} onClick={()=>setJobsPage(jobsPage+1)}>Next</button></nav></>}
    {reviewTarget&&<PortalModal title={reviewTarget.kind==='report'?`Review report #${reviewTarget.record.report_id}`:`Cancel request #${reviewTarget.record.request_id}`} onClose={()=>setReviewTarget(null)} busy={busy}>
      {error&&<p role="alert" className="ho-error">{error}</p>}<p>{reviewTarget.kind==='report'?reviewTarget.record.description:reviewTarget.record.job_description}</p>{reviewTarget.record.resolution_notes&&<p>Previous decision: {reviewTarget.record.resolution_notes}</p>}
      <form className="ho-form" onSubmit={async event=>{event.preventDefault();const success=reviewTarget.kind==='report'?await resolve(reviewTarget.record.report_id,decision):await cancel(reviewTarget.record.request_id);if(success)setReviewTarget(null);}}>
        {reviewTarget.kind==='report'&&<label>Report decision<select value={decision} onChange={event=>setDecision(event.target.value)}>{['Under Review','Resolved','Dismissed'].map(value=><option key={value}>{value}</option>)}</select></label>}
        <label>Review notes<textarea required minLength={5} maxLength={reviewTarget.kind==='report'?2000:1000} value={notes} onChange={event=>setNotes(event.target.value)}/></label><button disabled={busy||notes.trim().length<5}>{reviewTarget.kind==='report'?'Save report decision':'Confirm cancellation'}</button>
      </form></PortalModal>}
  </section>;
  if (isReviews) {
    const rows = data?.data || [];
    const summary = data?.summary || null;
    const totalReviews = summary?.total_reviews ?? data?.total ?? rows.length;
    const avgRating = summary?.average_rating ?? (rows.length ? (rows.reduce((sum, r) => sum + Number(r.rating_score || 0), 0) / rows.length) : null);
    const bayesianRating = summary?.bayesian_rating ?? avgRating;
    const sentimentScore = summary?.sentiment_score ?? (avgRating ? Math.round((avgRating / 5) * 95) : 78);
    const sentimentLabel = summary?.sentiment_label ?? 'Positive';
    const distribution = summary?.rating_distribution || {
      5: rows.filter(r => Number(r.rating_score) === 5).length,
      4: rows.filter(r => Number(r.rating_score) === 4).length,
      3: rows.filter(r => Number(r.rating_score) === 3).length,
      2: rows.filter(r => Number(r.rating_score) === 2).length,
      1: rows.filter(r => Number(r.rating_score) === 1).length,
    };
    const highlights = summary?.strength_highlights || [];
    const categoryPosteriors = summary?.category_posteriors || [];

    return (
      <section className="ho-panel">
        <div className="ho-toolbar">
          <div>
            <h2>Reviews &amp; ratings</h2>
            <p className="ho-muted">Client feedback trains Hanaply’s AI worker recommendation engine to match you with future jobs in your best services.</p>
          </div>
          <button className="ho-button-secondary" disabled={busy} onClick={() => load()}>Refresh reviews</button>
        </div>
        {error && <p role="alert" className="ho-error">{error}</p>}
        {!data && !error && <LoadingSkeleton label="Loading reviews & ratings…" />}

        {data && (
          <>
            <div className="ho-rev-hero">
              <div className="ho-rev-score-box">
                <span className="ho-sub-card-eyebrow">OVERALL CLIENT RATING</span>
                <div className="ho-rev-big-rating">
                  <strong>{avgRating != null ? Number(avgRating).toFixed(1) : '—'}</strong>
                  <div>
                    <span className="ho-rev-stars" aria-hidden="true">{renderStars(avgRating || 5)}</span>
                    <small>{totalReviews} verified client {totalReviews === 1 ? 'review' : 'reviews'}</small>
                  </div>
                </div>
                <div className="ho-rev-ai-badges">
                  <span className="ho-sub-tier-pill pro">🤖 AI Bayesian Score: {bayesianRating != null ? Number(bayesianRating).toFixed(2) : '4.20'} / 5.0</span>
                  <span className="ho-sub-f2f-pill">Sentiment: {sentimentScore}% {sentimentLabel}</span>
                </div>
                {highlights.length > 0 && (
                  <div className="ho-rev-highlights">
                    <small>AI-detected feedback strengths:</small>
                    <div className="ho-custom-tags">
                      {highlights.map(tag => (
                        <span key={tag} className="ho-custom-tag">✓ {tag}</span>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="ho-rev-bars" aria-label="Star rating breakdown">
                {[5, 4, 3, 2, 1].map(star => {
                  const count = Number(distribution[star] ?? 0);
                  const pct = totalReviews > 0 ? Math.round((count / totalReviews) * 100) : 0;
                  const active = starFilter === star;
                  return (
                    <button
                      key={star}
                      type="button"
                      className={`ho-rev-bar-row ${active ? 'active' : ''}`}
                      onClick={() => { setStarFilter(active ? 0 : star); setPage(1); }}
                    >
                      <span className="ho-rev-bar-label">{star} ★</span>
                      <div className="ho-rev-bar-track" aria-hidden="true">
                        <div className="ho-rev-bar-fill" style={{ width: `${pct}%` }} />
                      </div>
                      <span className="ho-rev-bar-count">{count} ({pct}%)</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {categoryPosteriors.length > 0 && (
              <div className="ho-rev-categories">
                {categoryPosteriors.map(cat => (
                  <div key={cat.category_id || cat.category_name} className="ho-rev-cat-pill">
                    <strong>{cat.category_name}</strong>
                    <span>★ {Number(cat.bayesian_rating).toFixed(2)} AI score · {cat.review_count} {cat.review_count === 1 ? 'review' : 'reviews'} · {cat.sentiment_score}% positive</span>
                  </div>
                ))}
              </div>
            )}

            <div className="ho-rev-filter-bar">
              <span>Filter by rating:</span>
              <div className="ho-sub-cycle-toggle" role="group" aria-label="Filter reviews by star rating">
                <button type="button" className={starFilter === 0 ? 'active' : ''} onClick={() => { setStarFilter(0); setPage(1); }}>
                  All ({totalReviews})
                </button>
                {[5, 4, 3, 2, 1].map(star => (
                  <button
                    key={star}
                    type="button"
                    className={starFilter === star ? 'active' : ''}
                    onClick={() => { setStarFilter(star); setPage(1); }}
                  >
                    {star} ★ ({distribution[star] ?? 0})
                  </button>
                ))}
              </div>
            </div>

            {rows.length === 0 ? (
              <div className="ho-card ho-empty">
                <h3>{starFilter > 0 ? `No ${starFilter}-star reviews found` : 'No client reviews yet'}</h3>
                <p>
                  {starFilter > 0
                    ? 'Try switching back to All reviews to see your full feedback history.'
                    : 'Completed service requests that clients rate and review will appear here and train your AI recommendation score.'}
                </p>
              </div>
            ) : (
              <div className="ho-rev-grid">
                {rows.map((row, index) => {
                  const initials = String(row.client_name || 'C')
                    .split(/\s+/)
                    .filter(Boolean)
                    .slice(0, 2)
                    .map(part => part[0]?.toUpperCase())
                    .join('');
                  const score = Number(row.rating_score || 5);
                  return (
                    <article className="ho-card ho-rev-card" key={row.review_id || index}>
                      <div className="ho-rev-card-top">
                        <div className="ho-rev-client">
                          <span className="ho-rev-avatar" aria-hidden="true">{initials}</span>
                          <div>
                            <strong>{row.client_name}</strong>
                            <small>{dateLabel(row.created_at)} · Request #{row.request_id}</small>
                          </div>
                        </div>
                        <div className="ho-rev-rating-pill" aria-label={`${score} out of 5 stars`}>
                          <span aria-hidden="true">{renderStars(score)}</span>
                          <strong>{score}/5 · {row.client_name}</strong>
                        </div>
                      </div>

                      {row.category_name && (
                        <div className="ho-rev-job-meta">
                          <span className="ho-badge ho-badge-info">{row.category_name}</span>
                          {row.job_description && <small>{row.job_description}</small>}
                        </div>
                      )}

                      <p className="ho-rev-comment">{row.review_comment || 'No comment provided.'}</p>

                      <div className="ho-rev-card-foot">
                        <small>Request #{row.request_id}</small>
                        <small className="ho-rev-ai-tag">✓ Included in AI recommendation training</small>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}

            <nav className="ho-pagination" aria-label="Records pagination">
              <button className="ho-button-secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
              <span>Page {page}</span>
              <button className="ho-button-secondary" disabled={!data?.next_page_url} onClick={() => setPage(page + 1)}>Next</button>
            </nav>
          </>
        )}
      </section>
    );
  }
  return <section className="ho-panel"><h2>{section}</h2>{error && <p role="alert" className="ho-error">{error}</p>}{notice && <p role="status">{notice}</p>}
    {!data&&!error&&<LoadingSkeleton label={`Loading ${section.toLowerCase()}…`} />}
    {section === 'Support' && <form className="ho-card ho-form" onSubmit={submit}><h3>Report a booking issue</h3>
      <label>Request number<input required type="number" min="1" value={form.request_id} onChange={e => setForm({ ...form, request_id: e.target.value })} /></label>
      <label>Issue<select value={form.report_category} onChange={e => setForm({ ...form, report_category: e.target.value })}>{['Service issue', 'Payment issue', 'Safety concern', 'Other'].map(type => <option key={type}>{type}</option>)}</select></label>
      <label>Description<textarea required minLength={10} maxLength={3000} value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} /></label><button disabled={busy}>Submit report</button></form>}
    {section === 'Jobs & disputes' && <label>Review notes<input minLength={5} maxLength={2000} value={notes} onChange={e => setNotes(e.target.value)} /></label>}
    {section === 'Rates & categories' && <p>Current service categories. Workers set their own base rates in Profile &amp; services.</p>}
    {section==='Support'?<div className="ho-table-wrap"><table className="ho-data-table"><caption className="ho-sr-only">Your support reports</caption><thead><tr><th scope="col">Report</th><th scope="col">Request</th><th scope="col">Issue</th><th scope="col">Description</th><th scope="col">Status</th><th scope="col">Admin response</th></tr></thead><tbody>{(data?.data||[]).map(row=><tr key={row.report_id}><td>#{row.report_id}</td><td>#{row.request_id}</td><td>{row.report_category}</td><td>{row.description}</td><td><StatusBadge value={row.report_status}/></td><td>{row.resolution_notes||'Awaiting review'}</td></tr>)}{data?.data?.length===0&&<tr><td colSpan={6} className="ho-table-empty">No reports found.</td></tr>}</tbody></table></div>:(data?.data || []).map((row, index) => <article className="ho-card" key={row.report_id || row.review_id || row.user_id || row.category_id || index}>
      {section === 'Payments' ? <><h3>Payment #{row.payment_id} · Request #{row.request_id}</h3><p>₱{Number(row.amount).toFixed(2)} · {row.payment_status}</p><p>{row.payment_provider} · {row.payment_method} · Job: {row.request_status}</p>{row.paid_at && <p>Paid: {new Date(row.paid_at).toLocaleString()}</p>}</> : section === 'Reviews' ? <><h3>{row.rating_score}/5 · {row.client_name}</h3><p>{row.review_comment || 'No comment provided.'}</p><small>Request #{row.request_id}</small></> :
        section === 'Client accounts' ? <><h3>{row.full_name}</h3><p>{row.email} · {row.account_status}</p></> :
          section === 'Rates & categories' ? <><h3>{row.category_name}</h3><p>{row.description}</p><strong>{row.is_active ? 'Active' : 'Inactive'}</strong></> :
            <><h3>Report #{row.report_id} · Request #{row.request_id}</h3><p>{row.report_category} · {row.report_status}</p><p>{row.description}</p>{row.resolution_notes && <p>Admin response: {row.resolution_notes}</p>}
              {section === 'Jobs & disputes' && <div className="ho-actions">{['Under Review', 'Resolved', 'Dismissed'].map(status => <button key={status} disabled={busy || notes.trim().length < 5} onClick={() => resolve(row.report_id, status)}>{status}</button>)}</div>}</>}
    </article>)}
    {section!=='Support'&&data?.data?.length === 0 && <p>No records found.</p>}
    {jobs && <><h3>Service requests</h3>{jobs.data.map(job => <article className="ho-card" key={job.request_id}><strong>Request #{job.request_id} · {job.status}</strong><p>{job.job_description}</p><p>{job.service_address} · {new Date(job.scheduled_date).toLocaleString()}</p>{['Pending','Accepted'].includes(job.status)&&<button disabled={busy||notes.trim().length<5} onClick={()=>cancel(job.request_id)}>Cancel booking</button>}</article>)}</>}
    <nav className="ho-pagination" aria-label="Records pagination"><button className="ho-button-secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button><span>Page {page}</span><button className="ho-button-secondary" disabled={!data?.next_page_url && !jobs?.next_page_url} onClick={() => setPage(page + 1)}>Next</button></nav>
  </section>;
}

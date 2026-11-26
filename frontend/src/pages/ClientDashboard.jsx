import ProfileAvatar from '../components/ProfileAvatar';
import BrandLogo from '../components/BrandLogo';
import { SessionUserContext } from '../components/ProtectedRoute';
import OperationsPanel from '../components/OperationsPanel';
import { useContext, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import ClientCheckoutPanel from "../components/ClientCheckoutPanel";
import ClientBookingDialog from '../components/ClientBookingDialog';
import ClientPostJobDialog from '../components/ClientPostJobDialog';
import api from "../api/axios";
import WorkerMap from "../components/WorkerMap";
import WorkerProfileModal from '../components/WorkerProfileModal';
import useConfirmation from '../components/useConfirmation';
import LoadingSkeleton from '../components/LoadingSkeleton';
import "./ClientDashboard.css";

// Worker cards now use the authenticated Laravel API.
// Ratings and distances are intentionally omitted until those endpoints exist.
const SERVICE_KEYWORD_SYNONYMS = {
  plumbing: ['plumb', 'plumber', 'pipe', 'leak', 'faucet', 'sink', 'toilet', 'drain', 'clog', 'water', 'shower', 'valve', 'septic', 'pump', 'tap', 'hose'],
  electrical: ['electric', 'electrician', 'wire', 'wiring', 'outlet', 'socket', 'breaker', 'switch', 'light', 'bulb', 'power', 'circuit', 'voltage', 'panel', 'rewire'],
  carpentry: ['carpenter', 'carpentry', 'wood', 'cabinet', 'door', 'hinge', 'table', 'chair', 'roof', 'ceiling', 'floor', 'shelf', 'frame', 'furniture', 'window', 'partition'],
  appliance: ['appliance', 'aircon', 'ac', 'refrigerator', 'fridge', 'freezer', 'washing', 'washer', 'dryer', 'tv', 'television', 'microwave', 'oven', 'fan', 'cooker'],
  painting: ['paint', 'painter', 'painting', 'repaint', 'wall', 'primer', 'coat', 'varnish', 'brush', 'color'],
  masonry: ['mason', 'masonry', 'concrete', 'cement', 'tile', 'tiling', 'brick', 'walling', 'plaster'],
  welding: ['weld', 'welder', 'welding', 'gate', 'steel', 'metal', 'grill', 'iron'],
  cleaning: ['clean', 'cleaning', 'cleaner', 'housekeeping', 'sanitize', 'wash', 'deep clean'],
  solar: ['solar', 'panel', 'inverter', 'battery'],
  cctv: ['cctv', 'camera', 'surveillance', 'security camera'],
};

function inferServiceFromQuery(query, availableCategories) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return null;
  const realCategories = availableCategories.filter(c => c !== 'All trades');
  const directMatch = realCategories.find(c => c.toLowerCase().includes(q) || q.includes(c.toLowerCase()));
  if (directMatch) return directMatch;

  for (const [group, keywords] of Object.entries(SERVICE_KEYWORD_SYNONYMS)) {
    if (keywords.some(kw => q.includes(kw))) {
      const cat = realCategories.find(c => {
        const lower = c.toLowerCase();
        return lower.includes(group) || keywords.some(kw => lower.includes(kw));
      });
      if (cat) return cat;
    }
  }
  return null;
}

const SidebarItem = ({ icon, label, active, onClick }) => (
  <button type="button" className={`hc-nav-item ${active ? "hc-nav-active" : ""}`} onClick={onClick}>
    <span aria-hidden="true">{icon}</span><span>{label}</span>
  </button>
);

export default function ClientDashboard() {
  const navigate = useNavigate();
  const user = useContext(SessionUserContext);
  const { section: routeSection } = useParams();
  const destinations = {"Find workers":"dashboard","Job requests":"job-requests","My requests":"requests","Messages":"messages","Saved workers":"saved","Payments":"payments","Settings":"settings","Notifications":"notifications","Support":"support"};
  const currentSection = Object.entries(destinations).find(([,slug]) => slug === (routeSection || "dashboard"))?.[0] || "Find workers";
  const onlySaved = currentSection === "Saved workers";
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All trades");
  const [sort, setSort] = useState("nearest");
  const [saved, setSaved] = useState([]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const [rawWorkers, setRawWorkers] = useState([]);
  const [bookingWorker, setBookingWorker] = useState(null);
  const [postingJob, setPostingJob] = useState(false);
  const [profileWorker, setProfileWorker] = useState(null);
  const {confirm, confirmation} = useConfirmation();
  const [loadingWorkers, setLoadingWorkers] = useState(true);
  const [workerError, setWorkerError] = useState("");
  const [origin, setOrigin] = useState(null);
  const [visibleCount, setVisibleCount] = useState(6);

  useEffect(() => {
    if (!['Find workers','Saved workers'].includes(currentSection)) return;
    let active = true;
    setLoadingWorkers(true);
    api.get("/api/workers")
      .then(({ data }) => {
        if (!active) return;
        setRawWorkers(Array.isArray(data.data) ? data.data : []);
        setOrigin(data.origin || null);
        setWorkerError("");
      })
      .catch((error) => {
        if (active) setWorkerError(error.response?.data?.message || "Unable to load workers.");
      })
      .finally(() => { if (active) setLoadingWorkers(false); });
    return () => { active = false; };
  }, [currentSection]);

  const categories = useMemo(() => [
    "All trades",
    ...new Set(rawWorkers.flatMap(w => (w.skills || []).map(s => s.category_name)))
  ], [rawWorkers]);

  const inferredCategory = useMemo(
    () => category !== "All trades" ? category : inferServiceFromQuery(search, categories),
    [category, search, categories]
  );

  // Compute an AI / ML-trained suitability score & reasons for a worker based on client review feedback, Bayesian ratings, and the client's desired service.
  const evaluateWorkerForService = useMemo(() => {
    const query = search.trim().toLowerCase();
    const targetCategory = inferredCategory;
    const verifiedRates = rawWorkers
      .filter(w => w.verification_status === 'Verified' && Number(w.base_rate) > 0 && (!targetCategory || (w.skills || []).some(s => s.category_name === targetCategory)))
      .map(w => Number(w.base_rate));
    const avgCategoryRate = verifiedRates.length
      ? verifiedRates.reduce((a, b) => a + b, 0) / verifiedRates.length
      : 600;

    return (w) => {
      const baseRank = Number(w.ranking_score ?? 0);
      if (w.verification_status !== 'Verified') {
        return { score: -1, matchPercent: 0, matchedSkill: null, reasons: [], mlInsights: null };
      }

      const skills = w.skills || [];
      const matchedSkill = targetCategory
        ? skills.find(s => s.category_name.toLowerCase() === targetCategory.toLowerCase())
        : query
          ? skills.find(s => s.category_name.toLowerCase().includes(query)) || skills[0]
          : skills[0];

      const ml = w.ml_profile || null;
      let score = baseRank;
      const reasons = [];

      // 1. Service-specific skill match & specialization
      if (targetCategory && matchedSkill) {
        score += 14;
        const skillJobs = Number(matchedSkill.completed_jobs ?? 0);
        const skillRating = matchedSkill.rating_avg != null ? Number(matchedSkill.rating_avg) : null;
        const skillExp = Number(matchedSkill.years_experience ?? w.years_experience ?? 0);

        score += Math.min(10, skillJobs * 2.5);
        if (skillRating != null) {
          score += (skillRating / 5) * 6;
        }
        score += Math.min(5, skillExp * 0.5);

        // Focused trade specialist bonus
        if (skills.length <= 2) {
          score += 2.5;
        }

        if (skillJobs > 0 && skillRating != null) {
          reasons.push(`${skillJobs} completed ${matchedSkill.category_name} job${skillJobs > 1 ? 's' : ''} (★ ${skillRating.toFixed(1)})`);
        } else if (skillJobs > 0) {
          reasons.push(`${skillJobs} completed ${matchedSkill.category_name} job${skillJobs > 1 ? 's' : ''}`);
        } else if (skillExp > 0) {
          reasons.push(`${skillExp} yr${skillExp > 1 ? 's' : ''} in ${matchedSkill.category_name}`);
        } else {
          reasons.push(`Verified in ${matchedSkill.category_name}`);
        }
      } else if (matchedSkill) {
        if (w.rating_avg != null) {
          reasons.push(`★ ${Number(w.rating_avg).toFixed(1)} rating (${w.rating_count} review${w.rating_count === 1 ? '' : 's'})`);
        } else if (w.starting_rank_applied) {
          reasons.push('Verified background check');
        }
      }

      // 2. ML Feedback Sentiment & Empirical Bayesian Rating Posterior (trained from client ratings & review comments)
      if (ml) {
        const bayesianBoost = ((Number(ml.bayesian_rating ?? 4.2) - 4.0) / 1.0) * 6.0;
        const sentimentBoost = ((Number(ml.sentiment_score ?? 75) - 70) / 30.0) * 5.5;
        score += Math.max(-4, bayesianBoost + sentimentBoost);

        // Category-specific ML posterior when client selected or searched a service
        if (matchedSkill && ml.category_posteriors && ml.category_posteriors[matchedSkill.category_id]) {
          const catPost = ml.category_posteriors[matchedSkill.category_id];
          score += ((Number(catPost.bayesian_rating ?? 4.2) - 4.0) * 3.5);
        }

        if (Number(ml.trained_on_reviews ?? 0) > 0) {
          reasons.push(`AI Sentiment: ${ml.sentiment_score}% ${ml.sentiment_label || 'Positive'} (${ml.trained_on_reviews} review${ml.trained_on_reviews === 1 ? '' : 's'})`);
        }
        if (Array.isArray(ml.strength_highlights) && ml.strength_highlights.length > 0) {
          reasons.push(`Feedback highlights: "${ml.strength_highlights.slice(0, 2).join(', ')}"`);
        }
      }

      // 3. ML TF-IDF Learned Term Matching + Natural-language keyword match in review history, bio, or skills
      if (query) {
        const terms = query.split(/\s+/).filter(t => t.length >= 3);
        const bioLower = String(w.bio || '').toLowerCase();
        const skillText = skills.map(s => s.category_name.toLowerCase()).join(' ');
        const learnedTerms = ml?.learned_terms || {};
        const matchedReviewTerms = [];
        let tfidfBoost = 0;

        terms.forEach(t => {
          Object.entries(learnedTerms).forEach(([learnedWord, weight]) => {
            if (learnedWord.includes(t) || t.includes(learnedWord)) {
              tfidfBoost += Math.min(4.5, Number(weight) * 1.4);
              if (!matchedReviewTerms.includes(learnedWord)) {
                matchedReviewTerms.push(learnedWord);
              }
            }
          });
        });

        if (tfidfBoost > 0) {
          score += Math.min(11, tfidfBoost);
          reasons.push(`Past reviews mention "${matchedReviewTerms.slice(0, 2).join(', ')}"`);
        }

        const matchedTerms = terms.filter(t => bioLower.includes(t) || skillText.includes(t));
        if (matchedTerms.length > 0) {
          score += Math.min(8, matchedTerms.length * 3);
        }
      }

      // 4. Proximity & operating radius coverage
      if (w.distance_km != null) {
        const dist = Number(w.distance_km);
        const radius = Number(w.operating_radius_km ?? 10);
        if (dist <= radius) {
          score += 5 + Math.max(0, 3 - dist * 0.4);
          reasons.push(`${dist} km away (within ${radius} km service area)`);
        } else {
          score -= Math.min(8, (dist - radius) * 0.8);
          reasons.push(`${dist} km away`);
        }
      }

      // 5. Rate competitiveness for the requested service
      if (Number(w.base_rate) > 0) {
        const rate = Number(w.base_rate);
        if (rate <= avgCategoryRate) {
          score += 2.5;
        }
        reasons.push(`₱${rate.toFixed(2)} base rate`);
      }

      // 6. Pro tier priority
      if (w.subscription_plan === 'pro') {
        score += 3;
      }

      const matchPercent = Math.max(60, Math.min(99, Math.round(score)));
      return { score: Number(score.toFixed(1)), matchPercent, matchedSkill, reasons, mlInsights: ml };
    };
  }, [rawWorkers, search, inferredCategory]);

  const workers = useMemo(() => {
    const query = search.trim().toLowerCase();
    return rawWorkers
      .filter(w => {
        const skillNames = (w.skills || []).map(s => s.category_name);
        const matchesCategory = category === "All trades" || skillNames.includes(category);
        const matchesInferredService = inferredCategory && skillNames.includes(inferredCategory);
        const matchesText = !query
          || [w.full_name, w.bio, ...skillNames].join(" ").toLowerCase().includes(query)
          || Boolean(matchesInferredService);
        return matchesCategory && matchesText && (!onlySaved || saved.includes(w.worker_id));
      })
      .sort((a, b) => sort === "price"
        ? Number(a.base_rate ?? Infinity) - Number(b.base_rate ?? Infinity)
        : sort === "name"
          ? a.full_name.localeCompare(b.full_name)
          : ((b.ranking_score != null) - (a.ranking_score != null))
            || (inferredCategory
              ? evaluateWorkerForService(b).score - evaluateWorkerForService(a).score
              : Number(b.ranking_score ?? 0) - Number(a.ranking_score ?? 0)));
  }, [rawWorkers, search, category, inferredCategory, sort, saved, onlySaved, evaluateWorkerForService]);

  // Recommend the best verified, available worker (plus runner-up alternative) for the client's desired service.
  const { recommendedWorker, recommendedEvaluation, runnerUpWorker } = useMemo(() => {
    const candidates = workers.filter(w =>
      w.verification_status === 'Verified'
      && Boolean(Number(w.is_available))
      && (w.skills || []).length > 0
      && Number(w.base_rate) > 0
    );
    if (!candidates.length) {
      return { recommendedWorker: null, recommendedEvaluation: null, runnerUpWorker: null };
    }
    const ranked = candidates
      .map(w => ({ worker: w, evalResult: evaluateWorkerForService(w) }))
      .sort((a, b) =>
        b.evalResult.score - a.evalResult.score
        || Number(a.worker.base_rate ?? Infinity) - Number(b.worker.base_rate ?? Infinity)
      );
    return {
      recommendedWorker: ranked[0].worker,
      recommendedEvaluation: ranked[0].evalResult,
      runnerUpWorker: ranked[1]?.worker || null,
    };
  }, [workers, evaluateWorkerForService]);
  const recommendationTarget = category !== "All trades"
    ? category
    : inferredCategory
      ? `${inferredCategory} (${search.trim()})`
      : search.trim()
        ? `"${search.trim()}"`
        : "your job";

  // Show top 6 by default with a "Show More (+N)" button like the leaderboard design.
  const pagedWorkers = workers.slice(0, visibleCount);
  const remainingWorkers = Math.max(0, workers.length - pagedWorkers.length);
  useEffect(() => { setVisibleCount(6); }, [search, category, sort, onlySaved]);

  useEffect(() => { api.get('/api/client/saved-workers').then(({data}) => setSaved(data.worker_ids.map(Number))).catch(error => setNotice(error.response?.data?.message || 'Unable to load saved workers.')); }, []);
  const toggleSaved = async (id) => {
    try {
      if (saved.includes(id)) await api.delete(`/api/client/saved-workers/${id}`);
      else await api.put(`/api/client/saved-workers/${id}`);
      setSaved(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
    } catch (error) { setNotice(error.response?.data?.message || 'Unable to update saved workers.'); }
  };
  const goDemo = (name) => navigate(`/client/${destinations[name] || "dashboard"}`);
  const logout = async () => {
    if (!await confirm({title:'Log out of Hanaply?',message:'You will need to sign in again to manage your bookings and messages.',label:'Yes, log out',cancelLabel:'Stay signed in'})) return;
    try {
      await api.post("/logout");
      navigate("/login", { replace: true });
    } catch (error) {
      setNotice(error.response?.data?.message || "Logout failed. Please try again.");
    }
  };
  const chooseNav = (name) => {
    setMenuOpen(false);
    if (name === "Logout") logout();
    else goDemo(name);
  };

  return (
    <div className="hc-shell">
      <header className="hc-topbar">
        <div className="hc-brand"><BrandLogo /><span><strong>Hanaply</strong><small>SERVICE NETWORK</small></span></div>
        <div className="hc-crumb">Bongabong, Oriental Mindoro <span>/</span> Find skilled workers</div>
        <div className="hc-account"><button type="button" className="hc-icon-btn" onClick={() => goDemo("Notifications")} aria-label="Notifications">♧</button><button className="profile-avatar-link" aria-label="Open account settings" onClick={() => goDemo("Settings")}><ProfileAvatar user={user} /></button><span className="hc-account-text">Client portal</span><button type="button" className="hc-menu-btn" onClick={() => setMenuOpen(v => !v)} aria-expanded={menuOpen}>☰</button></div>
      </header>
      <div className="hc-location-strip">Bongabong, Oriental Mindoro <span>Client portal</span></div>
      <aside className={`hc-sidebar ${menuOpen ? "hc-sidebar-open" : ""}`}>
        <div className="hc-side-label">CLIENT WORKSPACE</div>
        <SidebarItem icon="⌖" label="Find workers" active={currentSection === "Find workers"} onClick={() => chooseNav("Find workers")} />
        <SidebarItem icon="✦" label="Job requests" active={currentSection === "Job requests"} onClick={() => chooseNav("Job requests")} />
        <SidebarItem icon="▤" label="My requests" active={currentSection === "My requests"} onClick={() => chooseNav("My requests")} />
        <SidebarItem icon="◉" label="Messages" active={currentSection === "Messages"} onClick={() => chooseNav("Messages")} />
        <SidebarItem icon="♡" label="Saved workers" active={onlySaved} onClick={() => chooseNav("Saved workers")} />
        <SidebarItem icon="⚙" label="Settings" active={currentSection === "Settings"} onClick={() => chooseNav("Settings")} />
        <div className="hc-side-bottom"><strong>Need help?</strong><p>Review your requests or report a booking issue.</p><button type="button" onClick={() => goDemo("Support")}>Contact support →</button></div>
        <button type="button" className="hc-signout" onClick={logout}>↪ Log out</button>
      </aside>
      <main className="hc-main">
      {notice && <div role="status" className="hc-notice">{notice}<button type="button" onClick={()=>setNotice("")} aria-label="Dismiss notice">×</button></div>}
      {!(["Find workers", "Saved workers"].includes(currentSection)) ? (
        currentSection === "Payments" ? <ClientCheckoutPanel /> :
          <OperationsPanel role="client" section={currentSection === "My requests" ? "My Requests" : currentSection === "Job requests" ? "Job Requests" : currentSection} />
      ) : <>
        <div className="hc-intro"><div><span className="hc-eyebrow">LOCAL SERVICE PROVIDERS</span><h1>{onlySaved ? "Your saved workers" : "Find the right worker nearby"}</h1><p>Browse worker profiles, skills and base rates from Hanaply, or post a job request to notify matching workers.</p></div><div className="hc-intro-actions"><button type="button" className="hc-post-job-btn" onClick={() => setPostingJob(true)}>+ Post a job request</button><button className="hc-outline hc-saved-desktop" onClick={() => chooseNav(onlySaved ? "Find workers" : "Saved workers")}>{onlySaved ? "← All workers" : `♡ Saved workers (${saved.length})`}</button></div></div>
        <div className="hc-search-panel">
          <div className="hc-location-input"><small>YOUR LOCATION</small><strong>📍 Bongabong, Oriental Mindoro</strong></div>
          <label className="hc-search-box"><span aria-hidden="true">⌕</span><input value={search} onChange={e => setSearch(e.target.value)} placeholder="What do you need help with?" aria-label="Search workers by name or service" />{search && <button onClick={() => setSearch("")} aria-label="Clear search">×</button>}</label>
          <div className="hc-categories">{categories.map(c=><button key={c} className={category===c ? "hc-chip hc-chip-on" : "hc-chip"} onClick={()=>setCategory(c)}>{c}</button>)}</div>
        </div>
        {workerError && <div role="alert" className="hc-notice">{workerError}</div>}
        {loadingWorkers && rawWorkers.length===0 ? <LoadingSkeleton variant="discovery" label="Loading workers and map…" /> : <div className="hc-content">
          <section className="hc-map-card" aria-label="Interactive worker map">
            <div className="hc-map-top"><span className="hc-pill">● {workers.length} WORKERS</span><span>{origin?.label || "Bongabong"}</span></div>
            <div className="hc-discovery-map">
              <WorkerMap workers={workers} origin={origin} onViewProfile={setProfileWorker} />
            </div>
          </section>
          <section className="hc-results hc-leaderboard-card" aria-label="Worker results">
            <div className="hc-lb-header">
              <div className="hc-lb-title">
                <span className="hc-lb-trophy" aria-hidden="true">🏆</span>
                <div>
                  <strong>Worker Leaderboard</strong>
                  <small>{workers.length} matching workers</small>
                </div>
              </div>
              <div className="hc-lb-controls">
                <span className="hc-lb-count-pill">Total: {workers.length}</span>
                <select aria-label="Sort workers" value={sort} onChange={e=>setSort(e.target.value)}><option value="nearest">Highest ranked</option><option value="price">Lowest base rate</option><option value="name">Name A–Z</option></select>
              </div>
            </div>

            {!loadingWorkers && !workerError && recommendedWorker && (
              <aside className="hc-recommend-card hc-lb-recommend" aria-label="Recommended worker">
                <div className="hc-lb-recommend-top">
                  <span className="hc-recommend-badge">🤖 AI Recommended best match for {recommendationTarget}</span>
                  {recommendedEvaluation && <span className="hc-match-pct">{recommendedEvaluation.matchPercent}% AI Match</span>}
                </div>
                <div className="hc-lb-recommend-row">
                  <div className="hc-lb-recommend-info">
                    <strong>{recommendedWorker.full_name}</strong>
                    <small>
                      {(recommendedWorker.skills || []).map(s => s.category_name).join(" · ")}
                      {` · Rank ${recommendedWorker.ranking_score}/100`}
                      {recommendedEvaluation?.mlInsights?.bayesian_rating != null && ` · AI Rating ${recommendedEvaluation.mlInsights.bayesian_rating}/5`}
                    </small>
                    {recommendedEvaluation?.reasons?.length > 0 && (
                      <div className="hc-recommend-reasons" aria-label="Recommendation reasons">
                        {recommendedEvaluation.reasons.map(reason => (
                          <span key={reason} className="hc-reason-chip">✓ {reason}</span>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="hc-lb-recommend-actions">
                    <button type="button" className="hc-outline" onClick={() => setProfileWorker(recommendedWorker)}>View</button>
                    <button type="button" className="hc-book" onClick={() => setBookingWorker(recommendedWorker)}>Book</button>
                  </div>
                </div>
                {runnerUpWorker && (
                  <div className="hc-recommend-runnerup">
                    <span>Alternative match: <strong>{runnerUpWorker.full_name}</strong> ({runnerUpWorker.base_rate != null ? `₱${Number(runnerUpWorker.base_rate).toFixed(0)}` : 'Rate not set'}{runnerUpWorker.distance_km != null ? ` · ${runnerUpWorker.distance_km} km` : ''})</span>
                    <button type="button" className="hc-worker-name" onClick={() => setProfileWorker(runnerUpWorker)}>Compare →</button>
                  </div>
                )}
              </aside>
            )}

            <div className="hc-lb-list" role="list">
              {!loadingWorkers && !workerError && pagedWorkers.map((w, idx) => {
                const rankNumber = idx + 1;
                const name = w.full_name || "Unnamed worker";
                const skills = (w.skills || []).map(item => item.category_name);
                const isRecommended = recommendedWorker && recommendedWorker.worker_id === w.worker_id;
                const isVerified = w.verification_status === 'Verified';
                const hasRank = isVerified && w.ranking_score != null;
                const tierClass = hasRank && rankNumber <= 3 ? `hc-lb-tier-${rankNumber}` : hasRank ? "hc-lb-tier-regular" : "hc-lb-tier-unverified";
                return (
                  <article
                    key={w.worker_id}
                    role="listitem"
                    className={`hc-lb-bar ${tierClass} ${isRecommended ? "hc-lb-bar-recommended" : ""}`}
                    onClick={(e) => {
                      if (!e.target.closest('button')) setProfileWorker(w);
                    }}
                  >
                    <span className="hc-lb-pos" aria-label={hasRank ? `Rank ${rankNumber}` : "Unranked"}>
                      {hasRank ? (rankNumber === 1 ? "👑" : `#${rankNumber}`) : "—"}
                    </span>
                    <div className="hc-lb-identity">
                      <button type="button" className="hc-worker-name hc-lb-name" onClick={() => setProfileWorker(w)}>{name}</button>
                      {w.subscription_plan === 'pro' && <span className="hc-lb-tag">★ PRO</span>}
                      {isRecommended && <span className="hc-lb-tag">★ Best Match</span>}
                      <small className="hc-lb-sub">
                        {skills.length ? skills.join(" · ") : "No skills listed"}
                        {w.base_rate != null && Number(w.base_rate) > 0 ? ` · ₱${Number(w.base_rate).toFixed(0)}` : ""}
                      </small>
                      <span className="ho-sr-only">
                        {!hasRank ? "Ranking score: Awaiting Admin verification" : `Ranking score: ${w.ranking_score}/100`}
                      </span>
                    </div>
                    {hasRank ? (
                      <span className="hc-lb-pts">{w.ranking_score} PTS</span>
                    ) : (
                      <button type="button" className="hc-lb-pts hc-lb-pts-unverified" disabled>Awaiting verification</button>
                    )}
                  </article>
                );
              })}
              {!loadingWorkers && !workerError && workers.length === 0 &&
                <div className="hc-empty">No workers match your filters, or this page has no worker records.</div>}
            </div>

            {remainingWorkers > 0 && (
              <button
                type="button"
                className="hc-lb-show-more"
                onClick={() => setVisibleCount(c => c + 5)}
              >
                Show More (+{Math.min(5, remainingWorkers)})
              </button>
            )}
            {visibleCount > 6 && workers.length > 6 && remainingWorkers === 0 && (
              <button
                type="button"
                className="hc-lb-show-more"
                onClick={() => setVisibleCount(6)}
              >
                Show Less
              </button>
            )}
          </section>
        </div>}
      </>}
      </main>
      {confirmation}
      {profileWorker && <WorkerProfileModal worker={profileWorker} isSaved={saved.includes(profileWorker.worker_id)} onToggleSave={() => toggleSaved(profileWorker.worker_id)} onClose={() => setProfileWorker(null)} onBook={worker => {setProfileWorker(null);setBookingWorker(worker);}} />}
      {bookingWorker && <ClientBookingDialog worker={bookingWorker} preferredCategory={inferredCategory || category} initialDescription={search.trim()} onClose={() => setBookingWorker(null)} onBooked={() => {setBookingWorker(null);navigate('/client/requests');}} />}
      {postingJob && <ClientPostJobDialog categories={categories} workers={rawWorkers} preferredCategory={inferredCategory || category} initialDescription={search.trim()} onClose={() => setPostingJob(false)} onPosted={(res) => {setPostingJob(false);setNotice(res?.message || 'Job request posted!');navigate('/client/requests');}} />}
      <nav className="hc-mobile-nav" aria-label="Client navigation"><button aria-current={currentSection === 'Find workers' ? 'page' : undefined} onClick={()=>chooseNav("Find workers")}>⌖<span>Find workers</span></button><button aria-current={currentSection === 'My requests' ? 'page' : undefined} onClick={()=>chooseNav("My requests")}>▤<span>Requests</span></button><button aria-current={currentSection === 'Messages' ? 'page' : undefined} onClick={()=>chooseNav("Messages")}>◉<span>Messages</span></button><button aria-label="More navigation options" aria-expanded={menuOpen} aria-current={!['Find workers', 'My requests', 'Messages'].includes(currentSection) ? 'page' : undefined} onClick={()=>setMenuOpen(v=>!v)}>☰<span>More</span></button></nav>
    </div>
  );
}

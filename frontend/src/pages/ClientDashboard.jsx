import ProfileAvatar from '../components/ProfileAvatar';
import BrandLogo from '../components/BrandLogo';
import { SessionUserContext } from '../components/ProtectedRoute';
import OperationsPanel from '../components/OperationsPanel';
import { useContext, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import ClientCheckoutPanel from "../components/ClientCheckoutPanel";
import ClientBookingDialog from '../components/ClientBookingDialog';
import SubscriptionPlanPanel from '../components/SubscriptionPlanPanel';
import api from "../api/axios";
import WorkerMap from "../components/WorkerMap";
import WorkerProfileModal from '../components/WorkerProfileModal';
import useConfirmation from '../components/useConfirmation';
import LoadingSkeleton from '../components/LoadingSkeleton';
import "./ClientDashboard.css";

// Worker cards now use the authenticated Laravel API.
// Ratings and distances are intentionally omitted until those endpoints exist.
const SidebarItem = ({ icon, label, active, onClick }) => (
  <button type="button" className={`hc-nav-item ${active ? "hc-nav-active" : ""}`} onClick={onClick}>
    <span aria-hidden="true">{icon}</span><span>{label}</span>
  </button>
);

export default function ClientDashboard() {
  const navigate = useNavigate();
  const user = useContext(SessionUserContext);
  const { section: routeSection } = useParams();
  const destinations = {"Find workers":"dashboard","My requests":"requests","Messages":"messages","Saved workers":"saved","Subscription plan":"plan","Payments":"payments","Settings":"settings","Notifications":"notifications","Support":"support"};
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
  const [profileWorker, setProfileWorker] = useState(null);
  const {confirm, confirmation} = useConfirmation();
  const [loadingWorkers, setLoadingWorkers] = useState(true);
  const [workerError, setWorkerError] = useState("");
  const [origin, setOrigin] = useState(null);
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 8;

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


  const workers = useMemo(() => {
    const query = search.trim().toLowerCase();
    return rawWorkers
      .filter(w => {
        const skillNames = (w.skills || []).map(s => s.category_name);
        return (category === "All trades" || skillNames.includes(category))
          && (!query || [w.full_name, w.bio, ...skillNames].join(" ").toLowerCase().includes(query))
          && (!onlySaved || saved.includes(w.worker_id));
      })
      .sort((a, b) => sort === "price"
        ? Number(a.base_rate ?? Infinity) - Number(b.base_rate ?? Infinity)
        : sort === "name"
          ? a.full_name.localeCompare(b.full_name)
          : ((b.ranking_score != null) - (a.ranking_score != null)) || (Number(b.ranking_score ?? 0) - Number(a.ranking_score ?? 0)));
  }, [rawWorkers, search, category, sort, saved, onlySaved]);

  // Recommend the best verified, available worker for the client's selected job/search.
  const recommendedWorker = useMemo(() => {
    const query = search.trim().toLowerCase();
    const candidates = workers.filter(w =>
      w.verification_status === 'Verified'
      && Boolean(Number(w.is_available))
      && (w.skills || []).length > 0
      && Number(w.base_rate) > 0
    );
    if (!candidates.length) return null;
    const scoreForJob = (w) => {
      let score = Number(w.ranking_score ?? 0);
      const skillNames = (w.skills || []).map(s => (s.category_name || '').toLowerCase());
      if (category !== "All trades" && skillNames.includes(category.toLowerCase())) score += 10;
      if (query && skillNames.some(s => s.includes(query))) score += 8;
      if (w.distance_km != null && w.operating_radius_km != null && Number(w.distance_km) <= Number(w.operating_radius_km)) score += 5;
      if (w.subscription_plan === 'pro') score += 3;
      return score;
    };
    return [...candidates].sort((a, b) => scoreForJob(b) - scoreForJob(a) || Number(a.base_rate ?? Infinity) - Number(b.base_rate ?? Infinity))[0];
  }, [workers, category, search]);
  const recommendationTarget = category !== "All trades" ? category : search.trim() ? `"${search.trim()}"` : "your job";

  // Pagination changes cards only; the map continues displaying ALL filtered workers.
  const pages = Math.max(1, Math.ceil(workers.length / PAGE_SIZE));
  const currentPage = Math.min(page, pages);
  const pagedWorkers = workers.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  useEffect(() => { setPage(1); }, [search, category, sort, onlySaved]);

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
        <SidebarItem icon="▤" label="My requests" active={currentSection === "My requests"} onClick={() => chooseNav("My requests")} />
        <SidebarItem icon="◉" label="Messages" active={currentSection === "Messages"} onClick={() => chooseNav("Messages")} />
        <SidebarItem icon="♡" label="Saved workers" active={onlySaved} onClick={() => chooseNav("Saved workers")} />
        <SidebarItem icon="✦" label="Subscription plan" active={currentSection === "Subscription plan"} onClick={() => chooseNav("Subscription plan")} />
        <SidebarItem icon="⚙" label="Settings" active={currentSection === "Settings"} onClick={() => chooseNav("Settings")} />
        <div className="hc-side-bottom"><strong>Need help?</strong><p>Review your requests or report a booking issue.</p><button type="button" onClick={() => goDemo("Support")}>Contact support →</button></div>
        <button type="button" className="hc-signout" onClick={logout}>↪ Log out</button>
      </aside>
      <main className="hc-main">
      {notice && <div role="status" className="hc-notice">{notice}<button type="button" onClick={()=>setNotice("")} aria-label="Dismiss notice">×</button></div>}
      {!(["Find workers", "Saved workers"].includes(currentSection)) ? (
        currentSection === "Payments" ? <ClientCheckoutPanel /> :
        currentSection === "Subscription plan" ? <SubscriptionPlanPanel role="client" /> :
          <OperationsPanel role="client" section={currentSection === "My requests" ? "My Requests" : currentSection} />
      ) : <>
        <div className="hc-intro"><div><span className="hc-eyebrow">LOCAL SERVICE PROVIDERS</span><h1>{onlySaved ? "Your saved workers" : "Find the right worker nearby"}</h1><p>Browse worker profiles, skills and base rates from Hanaply.</p></div><button className="hc-outline hc-saved-desktop" onClick={() => chooseNav(onlySaved ? "Find workers" : "Saved workers")}>{onlySaved ? "← All workers" : `♡ Saved workers (${saved.length})`}</button></div>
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
          <section className="hc-results hc-leaderboard-panel" aria-label="Worker results">
            <div className="hc-results-head">
              <div>
                <span className="hc-eyebrow">LIVE RANKINGS</span>
                <strong>{workers.length} matching workers</strong>
                <small>Click any worker on the leaderboard to inspect their full profile.</small>
              </div>
              <select aria-label="Sort workers" value={sort} onChange={e=>setSort(e.target.value)}><option value="nearest">Highest ranked</option><option value="price">Lowest base rate</option><option value="name">Name A–Z</option></select>
            </div>
            {!loadingWorkers && !workerError && recommendedWorker && (
              <aside className="hc-recommend-card" aria-label="Recommended worker">
                <div className="hc-recommend-badge">★ Recommended best match for {recommendationTarget}</div>
                <div className="hc-recommend-body">
                  <div>
                    <strong>{recommendedWorker.full_name}</strong>
                    <p>{(recommendedWorker.skills || []).map(s => s.category_name).join(" · ")}</p>
                    <small>
                      Rank {recommendedWorker.ranking_score}/100
                      {recommendedWorker.starting_rank_applied ? " (Verified background check)" : recommendedWorker.rating_avg != null ? ` · ★ ${Number(recommendedWorker.rating_avg).toFixed(1)}` : ""}
                      {recommendedWorker.distance_km != null ? ` · ${recommendedWorker.distance_km} km away` : ""}
                      {recommendedWorker.base_rate != null ? ` · ₱${Number(recommendedWorker.base_rate).toFixed(2)} base rate` : ""}
                    </small>
                  </div>
                  <div className="hc-recommend-actions">
                    <button type="button" className="hc-outline" onClick={() => setProfileWorker(recommendedWorker)}>View profile</button>
                    <button type="button" className="hc-book" onClick={() => setBookingWorker(recommendedWorker)}>Book recommended</button>
                  </div>
                </div>
              </aside>
            )}
            <div className="hc-worker-list hc-rank-list" role="list">
              {!loadingWorkers && !workerError && pagedWorkers.map((w, idx) => {
                const rankNumber = (currentPage - 1) * PAGE_SIZE + idx + 1;
                const name = w.full_name || "Unnamed worker";
                const skills = (w.skills || []).map(item => item.category_name);
                const isSaved = saved.includes(w.worker_id);
                const available = Boolean(Number(w.is_available));
                const isRecommended = recommendedWorker && recommendedWorker.worker_id === w.worker_id;
                const isVerified = w.verification_status === 'Verified';
                const canBook = available && isVerified && w.skills?.length > 0 && Number(w.base_rate) > 0;
                const tierClass = isVerified && rankNumber <= 3 ? `hc-rank-top-${rankNumber}` : "";
                return (
                  <article
                    key={w.worker_id}
                    role="listitem"
                    className={`hc-worker-card hc-rank-row ${isRecommended ? "hc-worker-recommended" : ""} ${tierClass}`}
                    onClick={(e) => {
                      if (!e.target.closest('button')) setProfileWorker(w);
                    }}
                  >
                    <div className="hc-rank-main">
                      <div className={`hc-rank-badge ${tierClass}`} aria-label={isVerified ? `Rank ${rankNumber}` : "Unranked"}>
                        {isVerified && w.ranking_score != null ? `#${rankNumber}` : "—"}
                      </div>
                      <button type="button" className="hc-worker-profile-link" aria-label={`View ${name}'s profile`} onClick={() => setProfileWorker(w)}><ProfileAvatar user={w} /></button>
                      <div className="hc-rank-info">
                        <div className="hc-rank-title-row">
                          <h2>
                            <button type="button" className="hc-worker-name" onClick={() => setProfileWorker(w)}>{name}</button>
                            {w.subscription_plan === 'pro' && <span className="hc-best-pill">★ PRO</span>}
                            {isRecommended && <span className="hc-best-pill">★ Best Match</span>}
                          </h2>
                          <button
                            type="button"
                            className={`hc-heart ${isSaved ? "hc-heart-on" : ""}`}
                            onClick={() => toggleSaved(w.worker_id)}
                            aria-label={`${isSaved ? "Unsave" : "Save"} ${name}`}
                            aria-pressed={isSaved}
                          >
                            {isSaved ? "♥" : "♡"}
                          </button>
                        </div>
                        <p className="hc-rank-skills">{skills.length ? skills.join(" · ") : "No skills listed"}</p>
                        <div className="hc-rank-meta">
                          <span>{w.years_experience ?? "—"} yrs · {w.rating_avg == null ? (isVerified ? "Background check verified" : "Not yet rated") : `★ ${Number(w.rating_avg).toFixed(1)} (${w.rating_count})`}</span>
                          <span>· {w.completed_jobs ?? 0} jobs</span>
                          <span>· {w.distance_km == null ? "Distance unavailable" : `${w.distance_km} km`}</span>
                        </div>
                        <p className="hc-rank-score-line">
                          <strong>{!isVerified || w.ranking_score == null ? "Ranking score: Awaiting Admin verification" : `Ranking score: ${w.ranking_score}/100`}</strong>
                          {isVerified && w.starting_rank_applied ? " (Starting rank)" : ""}
                          {" · "}
                          <span>{available ? "● Available" : "○ Unavailable"}</span>
                          {!isVerified && <small> · {w.verification_status === 'Pending' ? 'Awaiting Admin review' : w.verification_status || "Unknown"}</small>}
                        </p>
                      </div>
                    </div>
                    <div className="hc-rank-side">
                      <div className="hc-rank-score-box">
                        <span className="hc-rank-score-num">{isVerified && w.ranking_score != null ? w.ranking_score : "—"}</span>
                        <small>{isVerified && w.ranking_score != null ? "/ 100 PTS" : "UNRANKED"}</small>
                      </div>
                      <strong className="hc-rank-rate">{w.base_rate == null ? "Rate not set" : `₱${Number(w.base_rate).toFixed(2)}`}</strong>
                      <div className="hc-rank-cta">
                        <button type="button" className="hc-outline hc-rank-view-btn" onClick={() => setProfileWorker(w)}>Details</button>
                        <button
                          type="button"
                          className="hc-book hc-rank-book-btn"
                          disabled={!canBook}
                          onClick={() => setBookingWorker(w)}
                        >
                          {w.verification_status !== 'Verified' ? 'Awaiting verification' : !available ? 'Currently unavailable' : 'Book Request'}
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
              {!loadingWorkers && !workerError && workers.length === 0 &&
                <div className="hc-empty">No workers match your filters, or this page has no worker records.</div>}
            {workers.length > PAGE_SIZE && (
              <nav aria-label="Worker card pagination" className="hc-rank-pagination">
                <button type="button" className="hc-outline" disabled={currentPage === 1} onClick={() => setPage(n => Math.max(1,n-1))}>← Previous</button>
                <span>Page {currentPage} of {pages}</span>
                <button type="button" className="hc-outline" disabled={currentPage === pages} onClick={() => setPage(n => Math.min(pages,n+1))}>Next →</button>
              </nav>
            )}
            </div>
          </section>
        </div>}
      </>}
      </main>
      {confirmation}
      {profileWorker && <WorkerProfileModal worker={profileWorker} onClose={() => setProfileWorker(null)} onBook={worker => {setProfileWorker(null);setBookingWorker(worker);}} />}
      {bookingWorker && <ClientBookingDialog worker={bookingWorker} onClose={() => setBookingWorker(null)} onBooked={() => {setBookingWorker(null);navigate('/client/requests');}} />}
      <nav className="hc-mobile-nav" aria-label="Client navigation"><button aria-current={currentSection === 'Find workers' ? 'page' : undefined} onClick={()=>chooseNav("Find workers")}>⌖<span>Find workers</span></button><button aria-current={currentSection === 'My requests' ? 'page' : undefined} onClick={()=>chooseNav("My requests")}>▤<span>Requests</span></button><button aria-current={currentSection === 'Messages' ? 'page' : undefined} onClick={()=>chooseNav("Messages")}>◉<span>Messages</span></button><button aria-label="More navigation options" aria-expanded={menuOpen} aria-current={!['Find workers', 'My requests', 'Messages'].includes(currentSection) ? 'page' : undefined} onClick={()=>setMenuOpen(v=>!v)}>☰<span>More</span></button></nav>
    </div>
  );
}

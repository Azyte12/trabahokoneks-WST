import { useCallback, useEffect, useRef, useState } from 'react';
import api from '../api/axios';
import PortalModal from './PortalModal';
import LoadingSkeleton from './LoadingSkeleton';
import { StatusBadge } from './AdminVerificationPanel';

const php = value => `₱${Number(value ?? 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const errText = e => e.response?.data?.errors ? Object.values(e.response.data.errors).flat().join(' ') : (e.response?.data?.message || e.message || 'Request failed');

function UsageMeter({ label, used, limit, isPro, unit }) {
  const numericUsed = Number(used ?? 0);
  const numericLimit = limit == null ? null : Number(limit);
  const atLimit = !isPro && numericLimit != null && numericUsed >= numericLimit;
  const pct = isPro || !numericLimit ? 100 : Math.min(100, Math.round((numericUsed / numericLimit) * 100));
  return (
    <div className={`ho-sub-meter ${atLimit ? 'ho-sub-meter-warn' : ''}`}>
      <div className="ho-sub-meter-top">
        <span>{label}</span>
        <strong>{numericUsed} / {isPro || numericLimit == null ? 'Unlimited' : numericLimit}</strong>
      </div>
      <div className="ho-sub-meter-track" aria-hidden="true">
        <div
          className={`ho-sub-meter-fill ${isPro ? 'pro' : atLimit ? 'warn' : ''}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <small>
        {isPro
          ? `Unlimited ${unit} active on Pro`
          : atLimit
            ? `Free limit reached (${numericLimit} ${unit}). Upgrade to Pro for unlimited access.`
            : `${Math.max(0, numericLimit - numericUsed)} ${unit} remaining on Free Plan`}
      </small>
    </div>
  );
}

export default function SubscriptionPlanPanel({ role }) {
  const isAdmin = role === 'admin';
  const [data, setData] = useState(null);
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(true);
  const [saving, setSaving] = useState(false);
  const [verifyingRef, setVerifyingRef] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [upgradeModal, setUpgradeModal] = useState(false);
  const [billingCycle, setBillingCycle] = useState('monthly');
  const [paymentMethod, setPaymentMethod] = useState('GCash');
  const returnHandled = useRef(false);

  const load = useCallback(async (signal) => {
    setBusy(true);
    setError('');
    try {
      const endpoint = isAdmin ? '/api/admin/subscriptions' : '/api/subscription';
      const response = await api.get(endpoint, { signal, params: isAdmin ? { page } : undefined });
      if (signal?.aborted) return;
      setData(response.data);

      if (!isAdmin && !returnHandled.current) {
        const params = new URLSearchParams(window.location.search);
        const checkoutState = params.get('checkout');
        const ref = params.get('reference');
        if (checkoutState === 'returned' && ref) {
          returnHandled.current = true;
          const verified = await api.post('/api/subscription/verify', { reference_number: ref });
          if (!signal?.aborted) {
            setNotice(verified.data.message || 'Xendit confirmed your Pro subscription.');
            const refreshed = await api.get('/api/subscription', { signal });
            if (!signal?.aborted) setData(refreshed.data);
          }
        } else if (checkoutState === 'cancelled') {
          returnHandled.current = true;
          setNotice('Xendit test checkout was closed. You can confirm or retry your Pro upgrade below.');
        }
      }
    } catch (e) {
      if (!signal?.aborted) setError(errText(e));
    } finally {
      if (!signal?.aborted) setBusy(false);
    }
  }, [isAdmin, page]);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load]);

  async function handleUpgrade(event, useXenditRedirect = false) {
    event?.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const payload = {
        billing_cycle: billingCycle,
        payment_method: paymentMethod,
        ...(useXenditRedirect ? { use_xendit_checkout: true } : {}),
      };
      const response = await api.post('/api/subscription/upgrade', payload);
      if (response.data.checkout_url) {
        const url = new URL(response.data.checkout_url);
        if (url.protocol === 'https:' && ['checkout-staging.xendit.co', 'dev.xen.to'].includes(url.hostname)) {
          window.location.assign(response.data.checkout_url);
          return;
        }
      }
      setNotice(response.data.message);
      setUpgradeModal(false);
      await load();
    } catch (e) {
      setError(errText(e));
    } finally {
      setSaving(false);
    }
  }

  async function handleVerify(referenceNumber) {
    setVerifyingRef(referenceNumber);
    setError('');
    setNotice('');
    try {
      const response = await api.post('/api/subscription/verify', { reference_number: referenceNumber });
      setNotice(response.data.message);
      await load();
    } catch (e) {
      setError(errText(e));
    } finally {
      setVerifyingRef(null);
    }
  }

  async function handleDowngrade() {
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const response = await api.post('/api/subscription/downgrade');
      setNotice(response.data.message);
      await load();
    } catch (e) {
      setError(errText(e));
    } finally {
      setSaving(false);
    }
  }

  if (busy && !data) return <LoadingSkeleton label="Loading subscription plan…" />;

  if (isAdmin) {
    const summary = data?.summary || {};
    const tx = data?.transactions || {};
    return (
      <section className="ho-panel">
        <div className="ho-toolbar">
          <div>
            <h2>Worker subscriptions</h2>
            <p className="ho-muted">Service job payments are settled face-to-face (F2F) on location. Hanaply monetizes through Worker Pro subscriptions while Clients use the platform for free.</p>
          </div>
          <button className="ho-button-secondary" disabled={busy} onClick={() => load()}>Refresh</button>
        </div>
        {error && <p role="alert" className="ho-error">{error}</p>}
        <div className="hp-grid4" style={{ marginBottom: 18 }}>
          <div className="hp-card"><div className="hp-kpi-label">Subscription revenue</div><div className="hp-kpi-value">{php(summary.total_revenue)}</div><div className="hp-kpi-foot">Confirmed Worker Pro upgrades</div></div>
          <div className="hp-card"><div className="hp-kpi-label">Pro Workers</div><div className="hp-kpi-value">{summary.pro_workers ?? 0}</div><div className="hp-kpi-foot">Unlimited jobs &amp; categories</div></div>
          <div className="hp-card"><div className="hp-kpi-label">Free Plan Workers</div><div className="hp-kpi-value">{summary.free_workers ?? summary.free_users ?? 0}</div><div className="hp-kpi-foot">3 jobs/mo · 3 categories</div></div>
          <div className="hp-card"><div className="hp-kpi-label">Client accounts</div><div className="hp-kpi-value">Free</div><div className="hp-kpi-foot">Always free · 100% F2F settlement</div></div>
        </div>
        <div className="ho-table-wrap">
          <table className="ho-data-table">
            <caption className="ho-sr-only">Subscription transactions</caption>
            <thead>
              <tr>
                <th scope="col">Reference</th>
                <th scope="col">Subscriber</th>
                <th scope="col">Role</th>
                <th scope="col">Billing cycle</th>
                <th scope="col">Provider / Method</th>
                <th scope="col">Amount</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {(tx.data || []).map(row => (
                <tr key={row.subscription_transaction_id}>
                  <td><strong>{row.reference_number}</strong></td>
                  <td>{row.full_name}<small>{row.email}</small></td>
                  <td>{row.role}</td>
                  <td>{row.billing_cycle}</td>
                  <td>{row.payment_provider || 'Xendit'} · {row.payment_method}</td>
                  <td>{php(row.amount)}</td>
                  <td><StatusBadge value={row.status} /></td>
                </tr>
              ))}
              {!tx.data?.length && <tr><td colSpan={7} className="ho-table-empty">No subscription purchases recorded yet.</td></tr>}
            </tbody>
          </table>
        </div>
        <nav className="ho-pagination" aria-label="Subscriptions pagination">
          <span>{tx.from || 0}–{tx.to || 0} of {tx.total || 0}</span>
          <button className="ho-button-secondary" disabled={page <= 1 || busy} onClick={() => setPage(p => p - 1)}>Previous</button>
          <span>Page {page} of {tx.last_page || 1}</span>
          <button className="ho-button-secondary" disabled={!tx.next_page_url || busy} onClick={() => setPage(p => p + 1)}>Next</button>
        </nav>
      </section>
    );
  }

  const isPro = data?.plan === 'pro';
  const usage = data?.usage || {};
  const pricing = data?.pricing || { monthly: role === 'worker' ? 199 : 99, annual: role === 'worker' ? 1990 : 990 };
  const xenditConfigured = Boolean(data?.xendit?.configured);
  const activePrice = billingCycle === 'annual' ? pricing.annual : pricing.monthly;

  return (
    <section className="ho-panel">
      <div className="ho-toolbar">
        <div>
          <h2>Subscription plan</h2>
          <p className="ho-muted">Choose the plan that fits your monthly activity. Xendit Sandbox Test Mode is enabled for safe demonstrations.</p>
        </div>
        <button className="ho-button-secondary" disabled={busy || saving} onClick={() => load()}>Refresh plan</button>
      </div>

      {notice && <p role="status" className="ho-success">{notice}</p>}
      {error && !upgradeModal && <p role="alert" className="ho-error">{error}</p>}

      {data && (
        <>
          <div className={`ho-sub-hero ${isPro ? 'ho-sub-hero-pro' : ''}`}>
            <div className="ho-sub-hero-info">
              <div className="ho-sub-badges">
                <span className={`ho-sub-tier-pill ${isPro ? 'pro' : ''}`}>
                  {isPro ? '★ HANAPLY PRO ACTIVE' : 'FREE PLAN TIER'}
                </span>
                <span className="ho-sub-f2f-pill">0% Job Commission · 100% F2F Payment</span>
              </div>
              <h3>Current plan: {data.plan_label} {isPro && '★'}</h3>
              <p>{data.payment_policy}</p>
              {isPro && data.expires_at && (
                <small className="ho-sub-expiry">
                  Pro membership valid until <strong>{new Date(data.expires_at).toLocaleDateString()}</strong>
                </small>
              )}
            </div>

            <div className="ho-sub-meters">
              <UsageMeter
                label={role === 'worker' ? 'Monthly accepted jobs' : 'Monthly booking requests'}
                used={usage.jobs_used_this_month}
                limit={usage.jobs_monthly_limit}
                isPro={isPro}
                unit={role === 'worker' ? 'jobs/month' : 'requests/month'}
              />
              {role === 'worker' ? (
                <UsageMeter
                  label="Service categories offered"
                  used={usage.skills_used}
                  limit={usage.skills_limit}
                  isPro={isPro}
                  unit="categories"
                />
              ) : (
                <UsageMeter
                  label="Saved favorite workers"
                  used={usage.saved_workers_used}
                  limit={usage.saved_workers_limit}
                  isPro={isPro}
                  unit="saved workers"
                />
              )}
            </div>
          </div>

          <div className="ho-sub-cycle-bar">
            <span>Billing cycle preview:</span>
            <div className="ho-sub-cycle-toggle" role="group" aria-label="Billing cycle preview">
              <button
                type="button"
                className={billingCycle === 'monthly' ? 'active' : ''}
                onClick={() => setBillingCycle('monthly')}
              >
                Monthly
              </button>
              <button
                type="button"
                className={billingCycle === 'annual' ? 'active' : ''}
                onClick={() => setBillingCycle('annual')}
              >
                Annual <small>Save 2 months</small>
              </button>
            </div>
          </div>

          <div className="ho-sub-grid">
            <article className={`ho-sub-card ${!isPro ? 'ho-sub-card-current' : ''}`}>
              <div className="ho-sub-card-head">
                <span className="ho-sub-card-eyebrow">STARTER ACCESS</span>
                <h3>Free Plan</h3>
                <div className="ho-sub-price">
                  <strong>₱0.00</strong>
                  <span>/ month</span>
                </div>
                <p className="ho-muted">Included for every {role} account with baseline monthly quotas.</p>
              </div>

              <ul className="ho-sub-features">
                {role === 'worker' ? (
                  <>
                    <li><span aria-hidden="true">✓</span><div><strong>Up to 3 accepted jobs / month</strong><small>Resets at the start of each calendar month</small></div></li>
                    <li><span aria-hidden="true">✓</span><div><strong>Up to 3 service categories</strong><small>Select from standard or custom trades</small></div></li>
                    <li><span aria-hidden="true">✓</span><div><strong>Standard map &amp; leaderboard listing</strong><small>Ranked automatically after Admin verification</small></div></li>
                    <li><span aria-hidden="true">✓</span><div><strong>100% Face-to-Face (F2F) job earnings</strong><small>Clients pay you directly on location</small></div></li>
                  </>
                ) : (
                  <>
                    <li><span aria-hidden="true">✓</span><div><strong>Up to 3 booking requests / month</strong><small>Resets at the start of each calendar month</small></div></li>
                    <li><span aria-hidden="true">✓</span><div><strong>Up to 5 saved favorite workers</strong><small>Bookmark trusted local specialists</small></div></li>
                    <li><span aria-hidden="true">✓</span><div><strong>Interactive map &amp; smart job recommender</strong><small>View live rankings and best-match workers</small></div></li>
                    <li><span aria-hidden="true">✓</span><div><strong>Direct Face-to-Face (F2F) payment</strong><small>Hand over payment on-site after job completion</small></div></li>
                  </>
                )}
              </ul>

              <div className="ho-sub-card-foot">
                {!isPro ? (
                  <button disabled className="ho-button-secondary ho-sub-btn">Current plan (Free)</button>
                ) : (
                  <button className="ho-button-secondary ho-sub-btn" disabled={saving} onClick={handleDowngrade}>Switch to Free Plan</button>
                )}
              </div>
            </article>

            <article className={`ho-sub-card ho-sub-card-pro ${isPro ? 'ho-sub-card-current' : ''}`}>
              <div className="ho-sub-popular-tag">★ RECOMMENDED FOR FULL ACCESS</div>
              <div className="ho-sub-card-head">
                <span className="ho-sub-card-eyebrow">UNLIMITED ACCESS</span>
                <h3>★ Hanaply Pro</h3>
                <div className="ho-sub-price">
                  <strong>{php(activePrice)}</strong>
                  <span>/ {billingCycle === 'annual' ? 'year' : 'month'}</span>
                </div>
                <p className="ho-muted">
                  {billingCycle === 'annual'
                    ? `Billed annually (${php(pricing.annual / 12)}/mo equivalent — 2 months free).`
                    : `Or ${php(pricing.annual)} / year to save 2 months.`}
                </p>
              </div>

              <ul className="ho-sub-features">
                {role === 'worker' ? (
                  <>
                    <li><span className="pro-icon" aria-hidden="true">★</span><div><strong>Unlimited accepted service jobs</strong><small>Never miss a client booking request</small></div></li>
                    <li><span className="pro-icon" aria-hidden="true">★</span><div><strong>Unlimited service categories &amp; &ldquo;Other&rdquo; jobs</strong><small>List every trade and specialty you offer</small></div></li>
                    <li><span className="pro-icon" aria-hidden="true">★</span><div><strong>★ PRO profile badge &amp; recommendation boost</strong><small>Stand out on the Worker Leaderboard and Best Match spotlight</small></div></li>
                    <li><span className="pro-icon" aria-hidden="true">✓</span><div><strong>Keep 100% of Face-to-Face (F2F) payments</strong><small>Zero platform commission on your completed jobs</small></div></li>
                  </>
                ) : (
                  <>
                    <li><span className="pro-icon" aria-hidden="true">★</span><div><strong>Unlimited service booking requests</strong><small>Book as many home or business repairs as you need</small></div></li>
                    <li><span className="pro-icon" aria-hidden="true">★</span><div><strong>Unlimited saved workers</strong><small>Build your complete directory of trusted local workers</small></div></li>
                    <li><span className="pro-icon" aria-hidden="true">★</span><div><strong>★ PRO Client priority badge</strong><small>Stand out when sending job requests to busy workers</small></div></li>
                    <li><span className="pro-icon" aria-hidden="true">✓</span><div><strong>Direct Face-to-Face (F2F) settlement</strong><small>Pay workers directly on location with 0% booking fees</small></div></li>
                  </>
                )}
              </ul>

              <div className="ho-sub-card-foot">
                {isPro ? (
                  <button disabled className="ho-sub-btn">★ Active Pro Plan</button>
                ) : (
                  <button className="ho-sub-btn" disabled={saving} onClick={() => { setError(''); setUpgradeModal(true); }}>
                    Upgrade to Pro Plan
                  </button>
                )}
              </div>
            </article>
          </div>

          <section className="ho-sub-history">
            <div className="ho-sub-history-head">
              <h3>Subscription billing history</h3>
              <small>Xendit Test Mode transactions</small>
            </div>
            <div className="ho-table-wrap">
              <table className="ho-data-table">
                <caption className="ho-sr-only">Your subscription history</caption>
                <thead>
                  <tr>
                    <th scope="col">Reference</th>
                    <th scope="col">Plan</th>
                    <th scope="col">Cycle</th>
                    <th scope="col">Provider / Method</th>
                    <th scope="col">Amount</th>
                    <th scope="col">Status</th>
                    <th scope="col" className="ho-cell-actions">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {(data.transactions || []).map(tx => (
                    <tr key={tx.subscription_transaction_id}>
                      <td><strong>{tx.reference_number}</strong></td>
                      <td>Hanaply Pro</td>
                      <td>{tx.billing_cycle}</td>
                      <td>{tx.payment_provider || 'Xendit'} · {tx.payment_method}</td>
                      <td>{php(tx.amount)}</td>
                      <td><StatusBadge value={tx.status} /></td>
                      <td className="ho-cell-actions">
                        {tx.status === 'Processing' ? (
                          <div className="ho-table-actions">
                            <button
                              type="button"
                              className="ho-button-secondary"
                              disabled={verifyingRef === tx.reference_number}
                              onClick={() => handleVerify(tx.reference_number)}
                            >
                              {verifyingRef === tx.reference_number ? 'Confirming…' : 'Confirm Xendit test payment'}
                            </button>
                          </div>
                        ) : (
                          <span>{tx.status === 'Paid' ? 'Xendit test confirmed' : '—'}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                  {!data.transactions?.length && (
                    <tr><td colSpan={7} className="ho-table-empty">No Pro subscription purchases yet.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {upgradeModal && (
            <PortalModal title="Upgrade to Hanaply Pro (Xendit Test Mode)" busy={saving} onClose={() => setUpgradeModal(false)}>
              {error && <p role="alert" className="ho-error">{error}</p>}
              <form className="ho-form" onSubmit={e => handleUpgrade(e, false)}>
                <div className="ho-sub-modal-summary">
                  <strong>★ Hanaply Pro ({role === 'worker' ? 'Worker' : 'Client'} Membership)</strong>
                  <p>Unlocks unlimited monthly jobs, unlimited {role === 'worker' ? 'service categories' : 'saved workers'}, and ★ PRO badge while keeping 100% face-to-face job settlements.</p>
                </div>
                <div className="ho-field-grid2">
                  <label>
                    Billing cycle
                    <select value={billingCycle} onChange={e => setBillingCycle(e.target.value)}>
                      <option value="monthly">Monthly — {php(pricing.monthly)} / month</option>
                      <option value="annual">Annual — {php(pricing.annual)} / year (Save 2 months)</option>
                    </select>
                  </label>
                  <label>
                    Xendit test payment channel
                    <select value={paymentMethod} onChange={e => setPaymentMethod(e.target.value)}>
                      <option value="GCash">GCash (Xendit Sandbox)</option>
                      <option value="QRPH">QR PH (Xendit Sandbox)</option>
                      <option value="Maya">Maya (Xendit Sandbox)</option>
                      <option value="Card">Debit / Credit Card (Xendit Sandbox)</option>
                    </select>
                  </label>
                </div>
                <div className="ho-table-actions" style={{ marginTop: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                  <button type="button" className="ho-button-secondary" disabled={saving} onClick={() => setUpgradeModal(false)}>
                    Cancel
                  </button>
                  {xenditConfigured && (
                    <button
                      type="button"
                      className="ho-button-secondary"
                      disabled={saving}
                      onClick={e => handleUpgrade(e, true)}
                    >
                      Open Xendit Hosted Checkout Page
                    </button>
                  )}
                  <button type="submit" disabled={saving}>
                    {saving ? 'Activating Pro…' : `Pay ${php(billingCycle === 'annual' ? pricing.annual : pricing.monthly)} & Activate Pro (Test Mode)`}
                  </button>
                </div>
              </form>
            </PortalModal>
          )}
        </>
      )}
    </section>
  );
}

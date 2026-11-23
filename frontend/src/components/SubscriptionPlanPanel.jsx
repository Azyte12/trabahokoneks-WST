import { useCallback, useEffect, useRef, useState } from 'react';
import api from '../api/axios';
import PortalModal from './PortalModal';
import LoadingSkeleton from './LoadingSkeleton';
import { StatusBadge } from './AdminVerificationPanel';

const php = value => `₱${Number(value ?? 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const errText = e => e.response?.data?.errors ? Object.values(e.response.data.errors).flat().join(' ') : (e.response?.data?.message || e.message || 'Request failed');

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
          <h2>Platform subscriptions</h2>
          <button className="ho-button-secondary" disabled={busy} onClick={() => load()}>Refresh</button>
        </div>
        <p className="ho-muted">Service job payments are settled face-to-face (F2F) on location. Hanaply monetizes through Worker and Client Pro subscriptions (Xendit Test Mode).</p>
        {error && <p role="alert" className="ho-error">{error}</p>}
        <div className="hp-grid4" style={{ marginBottom: 18 }}>
          <div className="hp-card"><div className="hp-kpi-label">Subscription revenue</div><div className="hp-kpi-value">{php(summary.total_revenue)}</div></div>
          <div className="hp-card"><div className="hp-kpi-label">Pro Workers</div><div className="hp-kpi-value">{summary.pro_workers ?? 0}</div></div>
          <div className="hp-card"><div className="hp-kpi-label">Pro Clients</div><div className="hp-kpi-value">{summary.pro_clients ?? 0}</div></div>
          <div className="hp-card"><div className="hp-kpi-label">Free Plan accounts</div><div className="hp-kpi-value">{summary.free_users ?? 0}</div></div>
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

  return (
    <section className="ho-panel">
      <div className="ho-toolbar">
        <h2>Subscription plan</h2>
        <button className="ho-button-secondary" disabled={busy || saving} onClick={() => load()}>Refresh plan</button>
      </div>
      <p className="ho-muted">Xendit Sandbox / Test Mode enabled. No real money is charged during testing and defense demonstrations.</p>
      {notice && <p role="status" className="ho-success">{notice}</p>}
      {error && !upgradeModal && <p role="alert" className="ho-error">{error}</p>}

      {data && (
        <>
          <div className="ho-profile-status">
            <strong>Current plan: {data.plan_label} {isPro && '★'}</strong>
            <p>{data.payment_policy}</p>
            <p>
              Monthly {role === 'worker' ? 'accepted jobs' : 'booking requests'}:{' '}
              <strong>
                {usage.jobs_used_this_month ?? 0} / {usage.jobs_monthly_limit == null ? 'Unlimited' : usage.jobs_monthly_limit}
              </strong>
              {' · '}
              {role === 'worker'
                ? `Service categories: ${usage.skills_used ?? 0} / ${usage.skills_limit == null ? 'Unlimited' : usage.skills_limit}`
                : `Saved workers: ${usage.saved_workers_used ?? 0} / ${usage.saved_workers_limit == null ? 'Unlimited' : usage.saved_workers_limit}`}
              {isPro && data.expires_at ? ` · Active until ${new Date(data.expires_at).toLocaleDateString()}` : ''}
            </p>
          </div>

          <div className="hp-two" style={{ marginTop: 16, marginBottom: 20 }}>
            <article className="ho-card">
              <h3>Free Plan — ₱0 / month</h3>
              <p className="ho-muted">Included for every {role} account with basic monthly usage limits.</p>
              <ul>
                {role === 'worker' ? (
                  <>
                    <li>Accept up to <strong>3 service jobs per month</strong></li>
                    <li>List up to <strong>3 service categories</strong></li>
                    <li>Standard directory &amp; map placement</li>
                    <li>Receive <strong>100% of job payment face-to-face (F2F)</strong></li>
                  </>
                ) : (
                  <>
                    <li>Send up to <strong>3 booking requests per month</strong></li>
                    <li>Save up to <strong>5 favorite workers</strong></li>
                    <li>Access interactive worker map &amp; job recommendations</li>
                    <li>Pay workers <strong>face-to-face (F2F) on location</strong></li>
                  </>
                )}
              </ul>
              {!isPro ? (
                <button disabled className="ho-button-secondary">Current plan (Free)</button>
              ) : (
                <button className="ho-button-secondary" disabled={saving} onClick={handleDowngrade}>Switch to Free Plan</button>
              )}
            </article>

            <article className="ho-card" style={{ border: '2px solid var(--theme-primary)' }}>
              <h3>★ Hanaply Pro — {php(pricing.monthly)} / month</h3>
              <p className="ho-muted">Or {php(pricing.annual)} / year (save 2 months). Full access with unlimited usage via Xendit Test Mode.</p>
              <ul>
                {role === 'worker' ? (
                  <>
                    <li><strong>Unlimited</strong> accepted service jobs every month</li>
                    <li><strong>Unlimited</strong> service categories &amp; custom &ldquo;Other&rdquo; jobs</li>
                    <li><strong>★ PRO badge</strong> on your profile card &amp; priority recommendation boost</li>
                    <li>Receive <strong>100% of job payment face-to-face (F2F)</strong> with 0% commission</li>
                  </>
                ) : (
                  <>
                    <li><strong>Unlimited</strong> service booking requests every month</li>
                    <li><strong>Unlimited</strong> saved workers</li>
                    <li><strong>★ PRO Client</strong> priority request badge</li>
                    <li>Pay workers <strong>face-to-face (F2F) on location</strong> with 0% platform fee</li>
                  </>
                )}
              </ul>
              {isPro ? (
                <button disabled>★ Active Pro Plan</button>
              ) : (
                <button disabled={saving} onClick={() => { setError(''); setUpgradeModal(true); }}>Upgrade to Pro Plan</button>
              )}
            </article>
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

          {upgradeModal && (
            <PortalModal title="Upgrade to Hanaply Pro (Xendit Test Mode)" busy={saving} onClose={() => setUpgradeModal(false)}>
              {error && <p role="alert" className="ho-error">{error}</p>}
              <form className="ho-form" onSubmit={e => handleUpgrade(e, false)}>
                <p>Xendit Sandbox Test Mode: Unlock unlimited monthly jobs and full Pro benefits while keeping 100% face-to-face job settlements.</p>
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
                <div className="ho-table-actions" style={{ marginTop: 8, flexWrap: 'wrap' }}>
                  <button type="submit" disabled={saving}>
                    {saving ? 'Activating Pro…' : `Pay ${php(billingCycle === 'annual' ? pricing.annual : pricing.monthly)} & Activate Pro (Test Mode)`}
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
                </div>
              </form>
            </PortalModal>
          )}
        </>
      )}
    </section>
  );
}

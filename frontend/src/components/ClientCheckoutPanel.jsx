
import { useCallback, useEffect, useRef, useState } from "react";
import api from "../api/axios";
import {StatusBadge} from './AdminVerificationPanel';
import LoadingSkeleton from './LoadingSkeleton';

export default function ClientCheckoutPanel() {
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [payingId, setPayingId] = useState(null);
  const [checkingId, setCheckingId] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [page, setPage] = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const mounted = useRef(false), version = useRef(0), request = useRef(null), action = useRef(false), returnHandled = useRef(false);
  const returnQuery = useRef(new URLSearchParams(window.location.search));
  const busy = loading || payingId !== null || checkingId !== null;
  const verify = useCallback(async ids => Promise.all(ids.map(async id => {
    try {
      const {data} = await api.post(`/api/client/requests/${id}/payment-status`);
      if (!['Pending','Processing','Paid','Failed','Refunded'].includes(data.payment_status)) throw new Error('Unexpected payment status response.');
      return {id,status:data.payment_status,message:data.message};
    } catch (e) { return {id,error:e.response?.data?.message || e.message || 'Unable to verify payment.'}; }
  })),[]);
  const load = useCallback(async (checkProvider=false) => {
    if (!mounted.current) return;
    const current = ++version.current;
    request.current?.abort();
    const controller = new AbortController(); request.current = controller;
    setLoading(true);
    setError("");
    try {
      const {data} = await api.get('/api/client/payable-requests',{signal:controller.signal,params:{page}});
      if (!mounted.current || controller.signal.aborted || current !== version.current) return;
      let rows = data.data || [];
      const returned = !returnHandled.current && returnQuery.current.get('checkout') === 'returned';
      if (checkProvider || returned || rows.some(row=>row.payment_status==='Processing'&&row.payment_method!=='cash')) {
        returnHandled.current = true;
        const returnedId = Number(returnQuery.current.get('request_id'));
        const ids = returned && Number.isSafeInteger(returnedId) && returnedId > 0 ? [returnedId]
          : rows.filter(row=>row.payment_status==='Processing'&&row.payment_method!=='cash'&&(!row.payment_provider||row.payment_provider==='Xendit')).map(row=>row.request_id);
        const results = await verify([...new Set(ids)]);
        if (!mounted.current || controller.signal.aborted || current !== version.current) return;
        rows = rows.map(row=>{const result=results.find(item=>item.id===row.request_id&&!item.error);return result?{...row,payment_status:result.status}:row;});
        const confirmed = results.filter(item=>item.status==='Paid');
        const failures = results.filter(item=>item.error);
        setNotice(confirmed.length?`Xendit confirmed payment for request${confirmed.length>1?'s':''} ${confirmed.map(item=>'#'+item.id).join(', ')}.`
          : failures.length?'':ids.length?'Payment checked with Xendit. No additional payment has been confirmed.':'Payment records refreshed.');
        if (failures.length) setError([...new Set(failures.map(item=>item.error))].join(' '));
      } else if (!returnHandled.current && returnQuery.current.get('checkout')==='cancelled') {
        returnHandled.current = true;
        setNotice('Checkout was closed. Check the payment status before trying again.');
      }
      setBookings(rows); setHasNext(Boolean(data.next_page_url));
    } catch (err) {
      if (mounted.current && !controller.signal.aborted && current === version.current) setError(err.response?.data?.message || 'Unable to load completed bookings.');
    } finally { if (mounted.current && current === version.current) setLoading(false); }
  },[page,verify]);
  useEffect(()=>{
    mounted.current = true; load();
    return ()=>{mounted.current=false;++version.current;request.current?.abort();};
  },[load]);
  useEffect(()=>{
    const refresh = () => { if (document.visibilityState === 'visible' && !action.current) load(); };
    window.addEventListener('focus', refresh);
    const timer = setInterval(refresh, 30000);
    return () => { window.removeEventListener('focus', refresh); clearInterval(timer); };
  },[load]);

  const checkPayment = async booking => {
    if (action.current) return;
    action.current = true; setCheckingId(booking.request_id); setError(''); setNotice('');
    const current = version.current;
    try {
      const [result] = await verify([booking.request_id]);
      if (!mounted.current || current !== version.current) return;
      if (result.error) throw new Error(result.error);
      setBookings(rows=>rows.map(row=>row.request_id===booking.request_id?{...row,payment_status:result.status}:row));
      setNotice(result.status==='Paid'?`Xendit confirmed payment for request #${booking.request_id}.`:result.message||'Xendit has not confirmed payment yet. You can resume the existing checkout.');
    } catch (e) { if (mounted.current && current === version.current) setError(e.message); }
    finally { action.current=false;if(mounted.current)setCheckingId(null); }
  };

  const handlePayment = async booking => {
    if (action.current) return;
    action.current = true; setPayingId(booking.request_id); setError(''); setNotice('');
    const current = version.current;
    try {
      if (booking.payment_status==='Processing') {
        const [result] = await verify([booking.request_id]);
        if (!mounted.current || current !== version.current) return;
        if (result.error) throw new Error(result.error);
        if (result.status==='Paid') {
          setBookings(rows=>rows.map(row=>row.request_id===booking.request_id?{...row,payment_status:'Paid'}:row));
          setNotice(`Xendit confirmed payment for request #${booking.request_id}.`);
          return;
        }
      }
      const response = await api.post(
        `/api/client/requests/${booking.request_id}/checkout`
      );
      if (!mounted.current || current !== version.current) return;

      const checkoutUrl = response.data.checkout_url;
      const url = new URL(checkoutUrl);

      if (
        url.protocol !== "https:" ||
        !["checkout-staging.xendit.co", "dev.xen.to"].includes(url.hostname) || url.username || url.password
      ) {
        throw new Error("Unexpected checkout URL.");
      }

      window.location.assign(checkoutUrl);

    } catch (err) {
      if (mounted.current && current === version.current) setError(
        err.response?.data?.message ||
        err.message ||
        "Unable to start checkout."
      );
    } finally { action.current=false;if(mounted.current)setPayingId(null); }
  };

  if (loading && !bookings.length) return <LoadingSkeleton label="Loading completed bookings…" />;

  return (
    <section className="ho-panel">
      <h2>Online Payments</h2>
      <p>Sandbox payments only. After checkout, return here to check the confirmed payment status.</p>
      <button className="ho-button-secondary" disabled={busy} onClick={() => load(true)}>Refresh payment status</button>
      {notice && <p role="status" className="ho-success">{notice}</p>}

      {error && (
        <p role="alert" className="ho-error">
          {error}
        </p>
      )}

      <div className="ho-table-wrap"><table className="ho-data-table"><caption className="ho-sr-only">Client payment records</caption><thead><tr><th scope="col">Request</th><th scope="col">Description</th><th scope="col">Amount</th><th scope="col">Completed</th><th scope="col">Payment status</th><th scope="col" className="ho-cell-actions">Action</th></tr></thead><tbody>{bookings.map((booking) => {
        const status = booking.payment_status || "Pending";
        const isPaid = status === "Paid";
        const isRefunded = status === "Refunded";
        const isProcessing = status === "Processing";

        return (
          <tr key={booking.request_id}>
            <td>Service Request #{booking.request_id}</td><td>{booking.job_description}</td><td>₱{Number(booking.total_amount).toFixed(2)}</td><td>{booking.completed_at?new Date(booking.completed_at.includes('T')?booking.completed_at:booking.completed_at.replace(' ','T')+'Z').toLocaleDateString():'—'}</td><td><StatusBadge value={status}/>{isProcessing&&<small>Checkout opened; payment is not yet confirmed.</small>}</td><td className="ho-cell-actions">
            {booking.payment_method === 'cash' ? <span>Historical cash record</span> : isPaid ? (
              <span>Payment completed</span>
            ) : isRefunded ? <span>Payment refunded</span> : booking.payment_provider && booking.payment_provider !== 'Xendit' ? <span>Previous provider payment: contact support for review</span> : isProcessing ? (
              <div className="ho-table-actions"><button className="ho-button-secondary" disabled={busy} onClick={()=>checkPayment(booking)}>{checkingId===booking.request_id?'Checking…':'Check payment status'}</button><button
                onClick={() => handlePayment(booking)}
                disabled={busy}
              >
                {payingId === booking.request_id
                  ? "Opening checkout..."
                  : "Resume Xendit Checkout"}
              </button></div>
            ) : (
              <button
                onClick={() => handlePayment(booking)}
                disabled={busy}
              >
                {payingId === booking.request_id
                  ? "Opening checkout..."
                  : "Pay with Xendit"}
              </button>
            )}</td>
          </tr>
        );
      })}{!bookings.length&&<tr><td colSpan={6} className="ho-table-empty">No completed bookings available for payment.</td></tr>}</tbody></table></div>
      <nav className="ho-pagination" aria-label="Payments pagination"><button className="ho-button-secondary" disabled={page <= 1||busy} onClick={() => setPage(page - 1)}>Previous</button><span>Page {page}</span><button className="ho-button-secondary" disabled={!hasNext||busy} onClick={() => setPage(page + 1)}>Next</button></nav>
    </section>
  );
}


import { useEffect, useState } from "react";
import api from "../api/axios";
import {StatusBadge} from './AdminVerificationPanel';

export default function ClientCheckoutPanel() {
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [payingId, setPayingId] = useState(null);
  const [error, setError] = useState("");
  const [page, setPage] = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");

    api.get("/api/client/payable-requests", {params: {page}})
      .then(({ data }) => {
        if (active) {setBookings(data.data || []);setHasNext(Boolean(data.next_page_url));}
      })
      .catch((err) => {
        if (active) {
          setError(
            err.response?.data?.message ||
            "Unable to load completed bookings."
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => { active = false; };
  }, [page, refresh]);

  const handlePayment = async (requestId) => {
    setPayingId(requestId);
    setError("");

    try {
      const response = await api.post(
        `/api/client/requests/${requestId}/checkout`
      );

      const checkoutUrl = response.data.checkout_url;
      const url = new URL(checkoutUrl);

      if (
        url.protocol !== "https:" ||
        url.hostname !== "checkout.paymongo.com"
      ) {
        throw new Error("Unexpected checkout URL.");
      }

      window.location.assign(checkoutUrl);

    } catch (err) {
      setError(
        err.response?.data?.message ||
        err.message ||
        "Unable to start checkout."
      );
      setPayingId(null);
    }
  };

  if (loading) return <p>Loading completed bookings...</p>;

  return (
    <section className="ho-panel">
      <h2>Online Payments</h2>
      <p>PayMongo test payments</p>
      <button className="ho-button-secondary" onClick={() => setRefresh(value => value + 1)}>Refresh payment status</button>

      {error && (
        <p role="alert" style={{ color: "#b91c1c" }}>
          {error}
        </p>
      )}

      <div className="ho-table-wrap"><table className="ho-data-table"><caption className="ho-sr-only">Client payment records</caption><thead><tr><th scope="col">Request</th><th scope="col">Description</th><th scope="col">Amount</th><th scope="col">Completed</th><th scope="col">Payment status</th><th scope="col" className="ho-cell-actions">Action</th></tr></thead><tbody>{bookings.map((booking) => {
        const status = booking.payment_status || "Pending";
        const isPaid = status === "Paid";
        const isProcessing = status === "Processing";

        return (
          <tr key={booking.request_id}>
            <td>Service Request #{booking.request_id}</td><td>{booking.job_description}</td><td>₱{Number(booking.total_amount).toFixed(2)}</td><td>{booking.completed_at?new Date(booking.completed_at.includes('T')?booking.completed_at:booking.completed_at.replace(' ','T')+'Z').toLocaleDateString():'—'}</td><td><StatusBadge value={status}/></td><td className="ho-cell-actions">
            {booking.payment_method === 'cash' ? <span>Historical cash record</span> : isPaid ? (
              <span>Payment completed</span>
            ) : isProcessing ? (
              <button
                onClick={() => handlePayment(booking.request_id)}
                disabled={payingId !== null}
              >
                {payingId === booking.request_id
                  ? "Opening checkout..."
                  : "Resume PayMongo Checkout"}
              </button>
            ) : (
              <button
                onClick={() => handlePayment(booking.request_id)}
                disabled={payingId !== null}
              >
                {payingId === booking.request_id
                  ? "Opening checkout..."
                  : "Pay with PayMongo"}
              </button>
            )}</td>
          </tr>
        );
      })}{!bookings.length&&<tr><td colSpan={6} className="ho-table-empty">No completed bookings available for payment.</td></tr>}</tbody></table></div>
      <nav className="ho-pagination" aria-label="Payments pagination"><button className="ho-button-secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button><span>Page {page}</span><button className="ho-button-secondary" disabled={!hasNext} onClick={() => setPage(page + 1)}>Next</button></nav>
    </section>
  );
}

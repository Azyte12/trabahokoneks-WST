
import { useEffect, useState } from "react";
import api from "../api/axios";

export default function ClientCheckoutPanel() {
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [payingId, setPayingId] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    api.get("/api/client/payable-requests")
      .then(({ data }) => {
        if (active) setBookings(data.data || []);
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
  }, []);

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
    <section style={{ padding: 20 }}>
      <h2>Online Payments</h2>
      <p>Pay securely through PayMongo.</p>

      {error && (
        <p role="alert" style={{ color: "#b91c1c" }}>
          {error}
        </p>
      )}

      {bookings.length === 0 && (
        <p>No completed bookings available for payment.</p>
      )}

      {bookings.map((booking) => {
        const status = booking.payment_status || "Pending";
        const isPaid = status === "Paid";
        const isProcessing = status === "Processing";

        return (
          <article
            key={booking.request_id}
            style={{
              background: "#fff",
              border: "1px solid #dce5e0",
              borderRadius: 12,
              padding: 20,
              marginBottom: 16
            }}
          >
            <h3>Service Request #{booking.request_id}</h3>

            <p>{booking.job_description}</p>

            <h2>
              ₱{Number(booking.total_amount).toFixed(2)}
            </h2>

            <p>Payment Status: {status}</p>

            {isPaid ? (
              <p style={{ color: "green" }}>Payment completed</p>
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
            )}
          </article>
        );
      })}
    </section>
  );
}

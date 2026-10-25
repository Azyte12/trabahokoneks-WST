
import { useEffect, useState } from "react";
import api from "../api/axios";

export default function WorkerApiTest() {
  const [workers, setWorkers] = useState([]);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    api.get("/api/workers")
      .then(({ data }) => {
        if (!active) return;

        setWorkers(data.data || []);
        setTotal(data.total || 0);
      })
      .catch((err) => {
        if (!active) return;

        setError(
          err.response?.data?.message ||
          "Unable to load workers."
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <section style={{ padding: 20 }}>
      <h2>Real Workers from Hanaply Database</h2>

      {loading && <p>Loading workers...</p>}
      {error && <p role="alert">{error}</p>}

      {!loading && !error && (
        <>
          <p>Workers in database query: {total}</p>

          {workers.length === 0 && (
            <p>No worker profiles found.</p>
          )}

          {workers.map((worker) => (
            <article
              key={worker.worker_id}
              style={{
                border: "1px solid #ddd",
                borderRadius: 10,
                padding: 16,
                marginBottom: 12
              }}
            >
              <h3>{worker.full_name}</h3>

              <p>
                Skills:{" "}
                {worker.skills.length
                  ? worker.skills
                      .map((skill) => skill.category_name)
                      .join(", ")
                  : "No skills added"}
              </p>

              <p>
                Base Rate: ₱{Number(worker.base_rate).toFixed(2)}
              </p>

              <p>
                Experience: {worker.years_experience ?? 0} years
              </p>

              <p>
                Availability:{" "}
                {worker.is_available ? "Available" : "Unavailable"}
              </p>

              <p>
                Verification: {worker.verification_status}
              </p>
            </article>
          ))}
        </>
      )}
    </section>
  );
}

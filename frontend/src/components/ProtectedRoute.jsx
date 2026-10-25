
import { useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import "./ProtectedRoute.css";
import api from "../api/axios";

function ProtectedRoute({ children, allowedRoles }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    api.get("/api/me")
      .then((response) => {
        if (active) {
          setUser(response.data.user ?? response.data);
        }
      })
      .catch(() => {
        if (active) setUser(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  if (loading) {
  return (
    <div className="auth-loading">
      <div className="auth-spinner"></div>
    </div>
  );
}

  if (!user) return <Navigate to="/login" replace />;

  if (!allowedRoles.includes(user.role)) {
    const destinations = {
      client: "/client/dashboard",
      worker: "/worker/dashboard",
      admin: "/admin/dashboard",
    };

    return (
      <Navigate
        to={destinations[user.role] || "/login"}
        replace
      />
    );
  }

  return children;
}

export default ProtectedRoute;

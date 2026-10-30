
import { createContext, useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import "./ProtectedRoute.css";
import api from "../api/axios";

export const SessionUserContext = createContext(null);

function ProtectedRoute({ children, allowedRoles }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    const refresh = () => api.get("/api/me", {signal:controller.signal})
      .then((response) => {
        if (!controller.signal.aborted) {
          setUser(response.data.user ?? response.data);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setUser(null);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    const focus = () => { if(document.visibilityState === 'visible') refresh(); };
    refresh();
    window.addEventListener('focus', focus);
    window.addEventListener('hanaply:profile-updated', refresh);
    document.addEventListener('visibilitychange', focus);
    return () => {
      controller.abort();
      window.removeEventListener('focus', focus);
      window.removeEventListener('hanaply:profile-updated', refresh);
      document.removeEventListener('visibilitychange', focus);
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

  return <SessionUserContext.Provider key={user.user_id} value={user}>{children}</SessionUserContext.Provider>;
}

export default ProtectedRoute;

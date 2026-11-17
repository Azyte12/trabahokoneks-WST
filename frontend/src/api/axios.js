
import axios from "axios";

// A deployed React build must never attempt to call the visitor's own
// localhost.  When the Laravel app and React build share one HTTPS origin,
// use that origin automatically.  Deployments with a separate API host should
// set REACT_APP_API_URL during the frontend build.
const configuredApiUrl = process.env.REACT_APP_API_URL?.trim();
const sameOriginApiUrl = typeof window !== "undefined" ? window.location.origin : "";

const api = axios.create({
    baseURL: configuredApiUrl || sameOriginApiUrl || "http://localhost:8000",
    withCredentials: true,
    withXSRFToken: true,
    headers: {
        Accept: "application/json",
    },
});

export default api;

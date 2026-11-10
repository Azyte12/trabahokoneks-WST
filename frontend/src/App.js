import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import Login from "./pages/Login";
import Register from "./pages/Register";
import ClientDashboard from "./pages/ClientDashboard";
import WorkerDashboard from "./pages/WorkerDashboard";
import AdminDashboard from "./pages/AdminDashboard";
import ProtectedRoute from "./components/ProtectedRoute";
import Landing from './pages/Landing';
import AppearanceProvider from './components/AppearanceProvider';
import { InstallAppProvider } from './components/InstallAppButton';

const protectedPage = (role, Page) => (
  <ProtectedRoute allowedRoles={[role]}>
    <Page />
  </ProtectedRoute>
);

export default function App() {
  return (
    <AppearanceProvider><InstallAppProvider><BrowserRouter>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />

        <Route path="/client/dashboard" element={protectedPage("client", ClientDashboard)} />
        <Route path="/client/:section" element={protectedPage("client", ClientDashboard)} />

        <Route path="/worker/dashboard" element={protectedPage("worker", WorkerDashboard)} />
        <Route path="/worker/:section" element={protectedPage("worker", WorkerDashboard)} />

        <Route path="/admin/dashboard" element={protectedPage("admin", AdminDashboard)} />
        <Route path="/admin/:section" element={protectedPage("admin", AdminDashboard)} />

        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    </BrowserRouter></InstallAppProvider></AppearanceProvider>
  );
}

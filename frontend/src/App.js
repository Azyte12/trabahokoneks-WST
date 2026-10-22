
import { useState } from "react";
import api from "./api/axios";

function App() {
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [user, setUser] = useState(null);
    const [message, setMessage] = useState("");
    const [loading, setLoading] = useState(false);

    // Test login
    const handleLogin = async (e) => {
        e.preventDefault();
        setLoading(true);
        setMessage("");

        try {
            await api.get("/sanctum/csrf-cookie");

            const response = await api.post("/login", {
                email,
                password,
            });

            setUser(response.data.user);
            setMessage("Login successful!");
            console.log("Login response:", response.data);
        } catch (error) {
            setUser(null);
            setMessage(
                error.response?.data?.message ||
                "Login failed. Check the browser console."
            );
            console.error("Login error:", error);
        } finally {
            setLoading(false);
        }
    };

    // Check authenticated session
    
const handleCheckSession = async () => {
    setLoading(true);
    setMessage("");

    try {
        const response = await api.get("/api/me");

        console.log("Session response:", response.data);

        const authenticatedUser =
            response.data.user ?? response.data;

        setUser(authenticatedUser);
        setMessage("Session is authenticated!");

    } catch (error) {
        console.error("Session error:", error);

        if (error.response?.status === 401) {
            setUser(null);
            setMessage("Not authenticated (401).");
        } else {
            setMessage(
                error.response?.data?.message ||
                "Session verification failed."
            );
        }
    } finally {
        setLoading(false);
    }
};


    // Test logout
    const handleLogout = async () => {
        setLoading(true);
        setMessage("");

        try {
            await api.post("/logout");

            setUser(null);
            setMessage("Logout successful!");
        } catch (error) {
            setMessage(
                error.response?.data?.message ||
                "Logout failed. Check the console."
            );
            console.error("Logout error:", error);
        } finally {
            setLoading(false);
        }
    };

    return (
        <div style={{ padding: "40px", maxWidth: "450px" }}>
            <h1>Hanaply Authentication Test</h1>

            <form onSubmit={handleLogin}>
                <div>
                    <label>Email</label>
                    <br />
                    <input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        required
                    />
                </div>

                <div style={{ marginTop: "12px" }}>
                    <label>Password</label>
                    <br />
                    <input
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        required
                    />
                </div>

                <button
                    type="submit"
                    disabled={loading}
                    style={{ marginTop: "16px" }}
                >
                    Login
                </button>
            </form>

            <hr style={{ margin: "24px 0" }} />

            <button
                onClick={handleCheckSession}
                disabled={loading}
            >
                Check Session
            </button>

            <button
                onClick={handleLogout}
                disabled={loading}
                style={{ marginLeft: "10px" }}
            >
                Logout
            </button>

            <p><strong>Status:</strong> {message}</p>

            {user && (
                <div>
                    <h3>Authenticated User</h3>
                    <p>Name: {user.full_name}</p>
                    <p>Email: {user.email}</p>
                    <p>Role: {user.role}</p>
                </div>
            )}
        </div>
    );
}

export default App;

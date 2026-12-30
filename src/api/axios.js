import axios from "axios";

// Local dev falls back to the backend's usual port. In a production build a
// missing VITE_API_URL is a deploy mistake: warn loudly, but do NOT throw at
// import time (that blanks the whole app, the login page included).
const rawApiUrl = (
  import.meta.env.VITE_API_URL ||
  (import.meta.env.DEV ? "http://localhost:8787/api" : "/api")
).replace(/\/+$/, "");

// Every backend route is mounted under /api (see backend/src/app.js). A very
// common mistake is setting VITE_API_URL to just the host, which makes every
// call hit Express's HTML 404 page, so add /api when it is missing.
const API_URL = /\/api$/.test(rawApiUrl) ? rawApiUrl : `${rawApiUrl}/api`;

if (!import.meta.env.VITE_API_URL && !import.meta.env.DEV) {
  console.error(
    "VITE_API_URL is not set for this build, so API calls go to /api on this site. " +
      "Set it in your host's environment variables (e.g. Vercel) and redeploy."
  );
}

// Main instance used by the whole app
const api = axios.create({
  baseURL: API_URL,
  withCredentials: true, // sends the httpOnly accessToken + refreshToken cookies
});

// Bare instance for the refresh call only (no interceptors => no refresh loops)
const refreshClient = axios.create({
  baseURL: API_URL,
  withCredentials: true,
});

// App.jsx registers this so we can switch to the login screen without a page reload
let onUnauthorized = null;
export const setUnauthorizedHandler = (fn) => {
  onUnauthorized = fn;
};

const forceLogout = () => {
  localStorage.removeItem("accessToken");
  if (onUnauthorized) onUnauthorized();
};

// Used by the Log out menu item: tells the server to drop the refresh token,
// then clears the local session either way so the user always ends up logged out.
export const logout = async () => {
  try {
    await api.post("/auth/logout");
  } catch {
    /* server unreachable or token already expired: still log out locally */
  }
  forceLogout();
};

// 401 on these routes means "wrong credentials / bad code", not "session expired"
const PUBLIC_AUTH_ROUTES = [
  "/auth/login",
  "/auth/register",
  "/auth/refresh",
  "/auth/verify-email",
  "/auth/resend-otp",
  "/auth/forgot-password",
  "/auth/reset-password",
];
const isPublicAuthRoute = (url = "") =>
  PUBLIC_AUTH_ROUTES.some((route) => url.includes(route));

// Attach the access token to every request
api.interceptors.request.use((config) => {
  const token = localStorage.getItem("accessToken");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Single-flight refresh: many failed requests share ONE refresh call
let refreshPromise = null;

const refreshAccessToken = () => {
  if (!refreshPromise) {
    refreshPromise = refreshClient
      .post("/auth/refresh")
      .then((res) => {
        const newToken = res.data?.data?.accessToken;
        if (!newToken) throw new Error("No accessToken in refresh response");
        localStorage.setItem("accessToken", newToken);
        return newToken;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
};

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    if (error.response?.status !== 401 || !originalRequest) {
      return Promise.reject(error);
    }
    if (isPublicAuthRoute(originalRequest.url)) {
      return Promise.reject(error);
    }
    if (originalRequest._retry) {
      forceLogout();
      return Promise.reject(error);
    }

    originalRequest._retry = true;

    try {
      const newToken = await refreshAccessToken();
      originalRequest.headers.Authorization = `Bearer ${newToken}`;
      return api(originalRequest);
    } catch {
      forceLogout();
      return Promise.reject(error);
    }
  }
);

export default api;
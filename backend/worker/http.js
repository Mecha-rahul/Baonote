export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...headers },
  });

export const ok = (data, message = "Success", status = 200, headers = {}) =>
  json({ success: true, data, message }, status, headers);

export const fail = (status, message) =>
  json({ success: false, data: null, message }, status);

export const allowedOrigins = (env) =>
  String(env.CORS_ORIGIN || "http://localhost:5173")
    .split(",")
    .map((o) => o.trim().replace(/\/+$/, ""))
    .filter(Boolean);

export const corsHeaders = (request, env) => {
  const origin = request.headers.get("Origin");
  const allowed = allowedOrigins(env);
  const isAllowed = !origin || allowed.includes(origin);
  return {
    ...(isAllowed && origin ? { "Access-Control-Allow-Origin": origin } : {}),
    "Access-Control-Allow-Credentials": "true",
    "Access-Control-Allow-Methods": "GET, POST, PATCH, PUT, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    Vary: "Origin",
  };
};

export const readBody = async (request) => {
  try {
    const body = await request.json();
    return body && typeof body === "object" ? body : {};
  } catch {
    return {};
  }
};

export const text = (value) => (typeof value === "string" ? value.trim() : "");
export const EMAIL_RE = /^\S+@\S+\.\S+$/;

export const getCookies = (request) => {
  const raw = request.headers.get("Cookie") || "";
  const out = {};
  for (const part of raw.split(";")) {
    const idx = part.indexOf("=");
    if (idx < 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
};

export const getToken = (request) => {
  const cookies = getCookies(request);
  if (cookies.accessToken) return cookies.accessToken;
  const auth = request.headers.get("Authorization") || "";
  return auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
};

// SameSite=None is needed when Pages (frontend) and Workers (API) are on
// different domains. If you route your API on the same domain as the frontend
// (recommended), set COOKIE_SAMESITE=Lax so cookies stay first-party.
export const setCookie = (name, value, { maxAge, path = "/", sameSite = "None" } = {}) => {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    "HttpOnly",
    "Secure",
    `SameSite=${sameSite}`,
    `Path=${path}`,
  ];
  if (maxAge !== undefined) parts.push(`Max-Age=${Math.floor(maxAge)}`);
  return parts.join("; ");
};

export const clearCookie = (name, { path = "/", sameSite = "None" } = {}) =>
  setCookie(name, "", { maxAge: 0, path, sameSite });

export const CORS_PREFLIGHT = (request, env) =>
  new Response(null, { status: 204, headers: corsHeaders(request, env) });

import { ApiError, CORS_PREFLIGHT, corsHeaders, fail, json } from "./http.js";
import { handleAuth, requireAuth } from "./auth.js";
import { handleApi } from "./boards.js";

const respond = (result, request, env) => {
  const headers = corsHeaders(request, env);
  const combined = new Headers(result.headers);
  for (const [k, v] of Object.entries(headers)) combined.set(k, v);
  // Emit separate Set-Cookie lines instead of one comma-joined header
  const cookies = result.headers?.["Set-Cookie"];
  if (cookies) {
    combined.delete("Set-Cookie");
    for (const cookie of Array.isArray(cookies) ? cookies : [cookies]) {
      combined.append("Set-Cookie", cookie);
    }
  }
  return new Response(result.body, {
    status: result.status,
    statusText: result.statusText,
    headers: combined,
  });
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (request.method === "OPTIONS") return CORS_PREFLIGHT(request, env);

    try {
      let result = null;

      if (path === "/" && request.method === "GET") {
        result = json({ success: true, message: "Baonote API (Cloudflare Worker) is running" });
      } else if (path === "/api/health" && request.method === "GET") {
        result = json({ success: true, message: "ok" });
      } else if (path.startsWith("/api/auth/")) {
        result = await handleAuth(request, env, path.slice("/api/auth".length));
      } else if (path.startsWith("/api")) {
        const user = await requireAuth(request, env);
        result = await handleApi(request, env, path.slice("/api".length), user);
      }

      if (!result) result = fail(404, "Not found");
      return respond(result, request, env);
    } catch (err) {
      const status = err instanceof ApiError ? err.status : 500;
      const message = err?.message || "Internal Server Error";
      if (status === 500) console.error("Worker error:", err);
      return respond(fail(status, message), request, env);
    }
  },

  // Free cron trigger: clear expired OTP hashes so they can't linger in D1.
  async scheduled(_event, env) {
    await env.DB.prepare("UPDATE users SET otp_hash = NULL, otp_expires = NULL, otp_purpose = NULL WHERE otp_expires IS NOT NULL AND otp_expires < ?")
      .bind(Date.now())
      .run();
  },
};

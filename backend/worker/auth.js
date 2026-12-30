import {
  ApiError,
  EMAIL_RE,
  clearCookie,
  corsHeaders,
  getCookies,
  getToken,
  json,
  ok,
  readBody,
  setCookie,
  text,
} from "./http.js";
import {
  generateOtp,
  hashPassword,
  parseDuration,
  randomId,
  sha256,
  signJwt,
  verifyJwt,
  verifyPassword,
} from "./crypto.js";
import { sendOtpEmail } from "./mail.js";
import {
  checkOtpAttempts,
  clearOtpAttempts,
  limitMailIp,
  recordOtpFailure,
} from "./limits.js";

const OTP_TTL_MS = 10 * 60 * 1000;
const REISSUE_COOLDOWN_MS = 60 * 1000;
const COOKIE_PATH_REFRESH = "/api/auth";

// Best-effort IP burst protection; D1 stores the per-email OTP + expiry.
const guardMail = (request) => {
  const { allowed, retryAfter } = limitMailIp(request);
  if (!allowed) {
    throw new ApiError(429, `Too many email requests. Try again in ${retryAfter} seconds.`);
  }
};

// Best-effort brute-force protection for OTP verification on this isolate.
const guardOtpAttempts = (email, purpose) => {
  const { allowed, retryAfter } = checkOtpAttempts(email, purpose);
  if (!allowed) {
    throw new ApiError(429, `Too many incorrect code attempts. Try again in ${retryAfter} seconds.`);
  }
};

const recentlySent = (user, purpose) =>
  user?.otp_purpose === purpose &&
  Number(user.otp_expires) > Date.now() + OTP_TTL_MS - REISSUE_COOLDOWN_MS;

const sameSite = (env) =>
  String(env.COOKIE_SAMESITE || "None").trim() === "Lax" ? "Lax" : "None";

const safeUser = (row) => ({
  id: row.id,
  _id: row.id,
  username: row.username,
  email: row.email,
  emailVerified: row.email_verified === 1,
  preferences: { theme: row.theme || "dark" },
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

const issueSession = async (env, row) => {
  const accessTtl = parseDuration(env.JWT_EXPIRES_IN, 15 * 60);
  const refreshTtl = parseDuration(env.JWT_REFRESH_EXPIRES_IN, 7 * 24 * 3600);

  const accessToken = await signJwt({ _id: row.id }, env.JWT_SECRET, accessTtl);
  const refreshToken = await signJwt({ _id: row.id }, env.JWT_REFRESH_SECRET, refreshTtl);

  await env.DB.prepare("UPDATE users SET refresh_token_hash = ?, updated_at = ? WHERE id = ?")
    .bind(await sha256(refreshToken), new Date().toISOString(), row.id)
    .run();

  const headers = {
    "Set-Cookie": [
      setCookie("accessToken", accessToken, { maxAge: accessTtl, path: "/", sameSite: sameSite(env) }),
      setCookie("refreshToken", refreshToken, { maxAge: refreshTtl, path: COOKIE_PATH_REFRESH, sameSite: sameSite(env) }),
    ],
  };

  return ok({ user: safeUser(row), accessToken }, "Logged in successfully", 200, headers);
};

export const requireAuth = async (request, env) => {
  const token = getToken(request);
  const payload = await verifyJwt(token, env.JWT_SECRET);
  if (!payload?._id) throw new ApiError(401, "Unauthorized request");
  const user = await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(payload._id).first();
  if (!user) throw new ApiError(401, "Invalid Access Token");
  return user;
};

export const handleAuth = async (request, env, path) => {
  const now = new Date().toISOString();
  const mailError = (err) =>
    new ApiError(500, err?.message || "Could not send the email. Please try again.");

  // POST /api/auth/register
  if (path === "/register" && request.method === "POST") {
    const body = await readBody(request);
    const username = text(body.username ?? body.name);
    const email = text(body.email).toLowerCase();
    const password = typeof body.password === "string" ? body.password : "";

    if (!username || !email || !password.trim()) throw new ApiError(400, "Fill all the required details.");
    if (!EMAIL_RE.test(email)) throw new ApiError(400, "Enter a valid email.");
    if (password.length < 8) throw new ApiError(400, "Password must be at least 8 characters.");

    guardMail(request);
    const existing = await env.DB.prepare("SELECT * FROM users WHERE email = ?").bind(email).first();
    if (existing && existing.email_verified === 1) {
      throw new ApiError(409, "User already exists. Go to Login");
    }
    if (recentlySent(existing, "verify")) {
      throw new ApiError(429, "Please wait a minute before requesting another code.");
    }

    const otp = generateOtp();
    const otpHash = await sha256(otp);
    const otpExpires = Date.now() + OTP_TTL_MS;
    const passwordHash = await hashPassword(password);

    let id;
    if (existing) {
      id = existing.id;
      await env.DB.prepare(
        `UPDATE users SET username = ?, password_hash = ?, email_verified = 0,
         otp_hash = ?, otp_expires = ?, otp_purpose = 'verify', updated_at = ? WHERE id = ?`
      ).bind(username, passwordHash, otpHash, otpExpires, now, id).run();
    } else {
      id = randomId();
      await env.DB.prepare(
        `INSERT INTO users (id, username, email, password_hash, email_verified,
         otp_hash, otp_expires, otp_purpose, theme, created_at, updated_at)
         VALUES (?, ?, ?, ?, 0, ?, ?, 'verify', 'dark', ?, ?)`
      ).bind(id, username, email, passwordHash, otpHash, otpExpires, now, now).run();
    }

    try {
      await sendOtpEmail(env, { to: email, username, otp, purpose: "verify" });
    } catch (err) {
      console.error("Registration OTP email failed:", err?.message || "unknown error");
      if (!existing) {
        await env.DB.prepare("DELETE FROM users WHERE id = ? AND email_verified = 0").bind(id).run();
      }
      throw mailError(err);
    }

    return ok({ email, requiresVerification: true }, "Verification code sent to your email.", 201);
  }

  // POST /api/auth/verify-email
  if (path === "/verify-email" && request.method === "POST") {
    const body = await readBody(request);
    const email = text(body.email).toLowerCase();
    const otp = text(body.otp);
    if (!email || !otp) throw new ApiError(400, "Email and code are required.");

    guardOtpAttempts(email, "verify");
    const user = await env.DB.prepare("SELECT * FROM users WHERE email = ?").bind(email).first();
    if (!user) throw new ApiError(400, "Invalid or expired code.");
    if (user.email_verified === 1) {
      return ok({ email, alreadyVerified: true }, "Email already verified. Please log in.");
    }
    if (
      user.otp_purpose !== "verify" ||
      !user.otp_expires ||
      user.otp_expires < Date.now() ||
      user.otp_hash !== (await sha256(otp))
    ) {
      recordOtpFailure(email, "verify");
      throw new ApiError(400, "Invalid or expired code.");
    }

    await env.DB.prepare(
      `UPDATE users SET email_verified = 1, otp_hash = NULL, otp_expires = NULL,
       otp_purpose = NULL, updated_at = ? WHERE id = ?`
    ).bind(now, user.id).run();
    clearOtpAttempts(email, "verify");

    const updated = await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(user.id).first();
    return issueSession(env, updated);
  }

  // POST /api/auth/resend-otp
  if (path === "/resend-otp" && request.method === "POST") {
    const body = await readBody(request);
    const email = text(body.email).toLowerCase();
    if (!email) throw new ApiError(400, "Email is required.");

    guardMail(request);
    const generic = "If that account needs verification, a new code was sent.";
    const user = await env.DB.prepare("SELECT * FROM users WHERE email = ?").bind(email).first();
    if (!user || user.email_verified === 1 || recentlySent(user, "verify")) return ok({}, generic);

    const otp = generateOtp();
    await env.DB.prepare(
      `UPDATE users SET otp_hash = ?, otp_expires = ?, otp_purpose = 'verify', updated_at = ? WHERE id = ?`
    ).bind(await sha256(otp), Date.now() + OTP_TTL_MS, now, user.id).run();

    try {
      await sendOtpEmail(env, { to: email, username: user.username, otp, purpose: "verify" });
    } catch (err) {
      console.error("Resend OTP email failed:", err?.message || "unknown error");
      throw mailError(err);
    }
    return ok({}, generic);
  }

  // POST /api/auth/login
  if (path === "/login" && request.method === "POST") {
    const body = await readBody(request);
    const email = text(body.email).toLowerCase();
    const password = typeof body.password === "string" ? body.password : "";
    if (!email || !password) throw new ApiError(400, "Email and password are required.");

    const user = await env.DB.prepare("SELECT * FROM users WHERE email = ?").bind(email).first();
    if (!user || !(await verifyPassword(password, user.password_hash))) {
      throw new ApiError(401, "Invalid email or password.");
    }
    if (user.email_verified !== 1) {
      throw new ApiError(403, "Please verify your email before logging in.");
    }
    return issueSession(env, user);
  }

  // POST /api/auth/forgot-password
  if (path === "/forgot-password" && request.method === "POST") {
    const body = await readBody(request);
    const email = text(body.email).toLowerCase();
    if (!email) throw new ApiError(400, "Email is required.");

    guardMail(request);
    const generic = "If an account exists for this email, a reset code was sent.";
    const user = await env.DB.prepare("SELECT * FROM users WHERE email = ?").bind(email).first();
    if (!user || recentlySent(user, "reset")) return ok({}, generic);

    const otp = generateOtp();
    await env.DB.prepare(
      `UPDATE users SET otp_hash = ?, otp_expires = ?, otp_purpose = 'reset', updated_at = ? WHERE id = ?`
    ).bind(await sha256(otp), Date.now() + OTP_TTL_MS, now, user.id).run();

    try {
      await sendOtpEmail(env, { to: email, username: user.username, otp, purpose: "reset" });
    } catch (err) {
      console.error("Password reset OTP email failed:", err?.message || "unknown error");
      throw mailError(err);
    }
    return ok({}, generic);
  }

  // POST /api/auth/reset-password
  if (path === "/reset-password" && request.method === "POST") {
    const body = await readBody(request);
    const email = text(body.email).toLowerCase();
    const otp = text(body.otp);
    const newPassword = typeof body.newPassword === "string" ? body.newPassword : "";
    if (!email || !otp || !newPassword) throw new ApiError(400, "Email, code and new password are required.");
    if (newPassword.length < 8) throw new ApiError(400, "Password must be at least 8 characters.");

    guardOtpAttempts(email, "reset");
    const user = await env.DB.prepare("SELECT * FROM users WHERE email = ?").bind(email).first();
    if (
      !user ||
      user.otp_purpose !== "reset" ||
      !user.otp_expires ||
      user.otp_expires < Date.now() ||
      user.otp_hash !== (await sha256(otp))
    ) {
      recordOtpFailure(email, "reset");
      throw new ApiError(400, "Invalid or expired code.");
    }

    await env.DB.prepare(
      `UPDATE users SET password_hash = ?, email_verified = 1, otp_hash = NULL,
       otp_expires = NULL, otp_purpose = NULL, refresh_token_hash = NULL, updated_at = ? WHERE id = ?`
    ).bind(await hashPassword(newPassword), now, user.id).run();
    clearOtpAttempts(email, "reset");

    return ok({}, "Password reset successfully. Please log in.");
  }

  // POST /api/auth/refresh
  if (path === "/refresh" && request.method === "POST") {
    const token = getCookies(request).refreshToken;
    if (!token) throw new ApiError(401, "No refresh token");
    const payload = await verifyJwt(token, env.JWT_REFRESH_SECRET);
    if (!payload?._id) throw new ApiError(401, "Invalid or expired refresh token");

    const user = await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(payload._id).first();
    if (!user || !user.refresh_token_hash || user.refresh_token_hash !== (await sha256(token))) {
      throw new ApiError(401, "Refresh token is no longer valid");
    }

    const accessTtl = parseDuration(env.JWT_EXPIRES_IN, 15 * 60);
    const accessToken = await signJwt({ _id: user.id }, env.JWT_SECRET, accessTtl);
    const headers = {
      "Set-Cookie": setCookie("accessToken", accessToken, { maxAge: accessTtl, path: "/", sameSite: sameSite(env) }),
    };
    return ok({ accessToken }, "Access token refreshed", 200, headers);
  }

  // POST /api/auth/logout
  if (path === "/logout" && request.method === "POST") {
    const user = await requireAuth(request, env);
    await env.DB.prepare("UPDATE users SET refresh_token_hash = NULL, updated_at = ? WHERE id = ?")
      .bind(now, user.id)
      .run();
    const headers = {
      "Set-Cookie": [
        clearCookie("accessToken", { path: "/", sameSite: sameSite(env) }),
        clearCookie("refreshToken", { path: COOKIE_PATH_REFRESH, sameSite: sameSite(env) }),
      ],
    };
    return ok({}, "Logged out successfully", 200, headers);
  }

  // GET /api/auth/me
  if (path === "/me" && request.method === "GET") {
    const user = await requireAuth(request, env);
    return ok(safeUser(user), "Current user fetched");
  }

  return null;
};

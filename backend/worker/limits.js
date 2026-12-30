/**
 * Best-effort in-memory rate limits (per Worker isolate).
 * D1 enforces the global per-email cooldown in auth.js; these limits protect
 * against bursts from one IP and brute-force OTP guessing on the same isolate.
 * No schema changes and no secrets stored.
 */

const MAIL_WINDOW_MS = 10 * 60 * 1000;
const MAIL_MAX_PER_IP = 10;
const OTP_WINDOW_MS = 10 * 60 * 1000;
const OTP_MAX_ATTEMPTS = 10;
const MAX_KEYS = 1000;

const ipHits = new Map(); // ip -> { count, resetAt }
const otpFails = new Map(); // `${email}:${purpose}` -> { count, resetAt }

const prune = (map, now) => {
  if (map.size < MAX_KEYS) return;
  for (const [key, entry] of map) {
    if (entry.resetAt <= now) map.delete(key);
  }
  if (map.size >= MAX_KEYS) map.clear();
};

export const limitMailIp = (request) => {
  const ip =
    request.headers.get("CF-Connecting-IP") ||
    request.headers.get("X-Forwarded-For")?.split(",")[0]?.trim() ||
    "unknown";
  const now = Date.now();
  prune(ipHits, now);

  const entry = ipHits.get(ip);
  if (!entry || entry.resetAt <= now) {
    ipHits.set(ip, { count: 1, resetAt: now + MAIL_WINDOW_MS });
    return { allowed: true, retryAfter: 0 };
  }
  if (entry.count >= MAIL_MAX_PER_IP) {
    return { allowed: false, retryAfter: Math.ceil((entry.resetAt - now) / 1000) };
  }
  entry.count += 1;
  return { allowed: true, retryAfter: 0 };
};

const keyFor = (email, purpose) => `${String(email || "").toLowerCase()}:${purpose}`;

export const checkOtpAttempts = (email, purpose) => {
  const now = Date.now();
  prune(otpFails, now);
  const entry = otpFails.get(keyFor(email, purpose));
  if (!entry || entry.resetAt <= now) return { allowed: true, retryAfter: 0 };
  if (entry.count >= OTP_MAX_ATTEMPTS) {
    return { allowed: false, retryAfter: Math.ceil((entry.resetAt - now) / 1000) };
  }
  return { allowed: true, retryAfter: 0 };
};

export const recordOtpFailure = (email, purpose) => {
  const now = Date.now();
  prune(otpFails, now);
  const key = keyFor(email, purpose);
  const entry = otpFails.get(key);
  if (!entry || entry.resetAt <= now) {
    otpFails.set(key, { count: 1, resetAt: now + OTP_WINDOW_MS });
  } else {
    entry.count += 1;
  }
};

export const clearOtpAttempts = (email, purpose) => {
  otpFails.delete(keyFor(email, purpose));
};

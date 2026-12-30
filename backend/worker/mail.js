/**
 * Gmail API email sender for Cloudflare Workers.
 *
 * Workers cannot open raw outbound TCP sockets, so Nodemailer SMTP transport
 * (smtp.gmail.com:465 / :587) is NOT compatible here. Instead we use Gmail's
 * HTTPS REST API with an OAuth2 refresh token — no Gmail password or App
 * Password is needed, and mail can be sent to any recipient address.
 *
 * Required Worker secrets:
 *   GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, GMAIL_REFRESH_TOKEN, GMAIL_FROM
 */

const enc = new TextEncoder();
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SEND_URL = "https://gmail.googleapis.com/gmail/v1/users/me/messages/send";
const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

// Module-scoped token cache (per Worker isolate). Access tokens last ~1 hour;
// refresh 60s before expiry. Never logged or returned to clients.
let cachedToken = null;
let cachedExpiresAt = 0;
let cachedKey = "";

const base64Url = (bytes) => {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

const emailAddress = (raw) => {
  const match = /<([^>]+)>/.exec(String(raw || "").trim());
  return String(match ? match[1] : raw || "").trim();
};

const safeErrorDetail = async (res) => {
  try {
    const body = await res.json();
    const reason = body?.error?.errors?.[0]?.reason || body?.error?.message || body?.error || "";
    return String(reason).replace(/[\r\n]+/g, " ").slice(0, 160);
  } catch {
    return "";
  }
};

const getAccessToken = async (env) => {
  const clientId = String(env.GMAIL_CLIENT_ID || "").trim();
  const clientSecret = String(env.GMAIL_CLIENT_SECRET || "").trim();
  const refreshToken = String(env.GMAIL_REFRESH_TOKEN || "").trim();
  const from = emailAddress(env.GMAIL_FROM);

  if (!clientId || !clientSecret || !refreshToken || !EMAIL_RE.test(from)) {
    throw new Error(
      "Gmail is not configured. Set the GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, GMAIL_REFRESH_TOKEN and GMAIL_FROM Worker secrets."
    );
  }

  const key = `${clientId}:${refreshToken}`;
  if (cachedToken && cachedKey === key && cachedExpiresAt > Date.now() + 60000) {
    return cachedToken;
  }

  let res;
  try {
    res = await fetch(TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: refreshToken,
        grant_type: "refresh_token",
      }),
    });
  } catch (err) {
    console.error("Gmail OAuth token request failed:", err?.name || "network error");
    throw new Error("Could not reach Google's token service. Try again shortly.");
  }

  if (!res.ok) {
    const detail = await safeErrorDetail(res);
    console.error("Gmail OAuth token error:", res.status, detail);
    if (detail === "invalid_grant") {
      throw new Error("Gmail refresh token is invalid or revoked. Generate a new GMAIL_REFRESH_TOKEN.");
    }
    throw new Error(`Gmail authentication failed (${res.status}${detail ? `: ${detail}` : ""}).`);
  }

  const data = await res.json();
  if (typeof data?.access_token !== "string" || !data.access_token) {
    console.error("Gmail OAuth response missing access_token");
    throw new Error("Gmail authentication returned no access token.");
  }

  cachedToken = data.access_token;
  cachedKey = key;
  cachedExpiresAt = Date.now() + Math.max(60, Number(data.expires_in) || 3600) * 1000;
  return cachedToken;
};

const buildText = ({ username, otp, purpose }) => {
  const intro =
    purpose === "reset"
      ? "Use this code to reset your Baonote password."
      : "Use this code to verify your Baonote account.";
  return [
    `Hi ${username || "there"},`,
    "",
    intro,
    "",
    `Your code: ${otp}`,
    "",
    "This code expires in 10 minutes.",
    "If you didn't request this, you can ignore this email.",
  ].join("\r\n");
};

export const sendOtpEmail = async (env, { to, username, otp, purpose }) => {
  const recipient = String(to || "").trim().toLowerCase();
  if (!EMAIL_RE.test(recipient)) {
    throw new Error("A valid recipient email is required.");
  }

  const from = emailAddress(env.GMAIL_FROM);
  const subject = `${otp} is your Baonote code`;
  const text = buildText({ username, otp, purpose });

  const message = [
    `From: Baonote <${from}>`,
    `To: ${recipient}`,
    `Subject: ${subject}`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: <${Date.now().toString(36)}.${crypto.randomUUID()}@gmail.com>`,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=UTF-8",
    "",
    text,
  ].join("\r\n");

  const accessToken = await getAccessToken(env);

  let res;
  try {
    res = await fetch(SEND_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ raw: base64Url(enc.encode(message)) }),
    });
  } catch (err) {
    console.error("Gmail send request failed:", err?.name || "network error");
    throw new Error("Could not reach Gmail's send service. Try again shortly.");
  }

  if (!res.ok) {
    const detail = await safeErrorDetail(res);
    console.error("Gmail API send error:", res.status, detail);
    if (res.status === 403 && /dailyLimit|quota|rate/i.test(detail)) {
      throw new Error("Gmail sending quota reached for today. Try again later.");
    }
    throw new Error(`Gmail could not send the code (${res.status}${detail ? `: ${detail}` : ""}).`);
  }

  // No tokens, OTPs, or recipient addresses are logged.
};

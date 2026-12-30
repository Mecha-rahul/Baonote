const enc = new TextEncoder();

const base64UrlEncode = (str) => {
  const bytes = enc.encode(str);
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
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

const sendViaResend = async (env, { to, subject, text }) => {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      // Accept either "you@domain.com" or "Baonote <you@domain.com>"
      from: /<.+>/.test(String(env.RESEND_FROM || ""))
        ? String(env.RESEND_FROM).trim()
        : `Baonote <${String(env.RESEND_FROM || "onboarding@resend.dev").trim()}>`,
      to: [to],
      subject,
      text,
    }),
  });
  if (!res.ok) {
    throw new Error(`Resend error (${res.status}): ${await res.text()}`);
  }
};

const sendViaGmail = async (env, { to, subject, text }) => {
  const clientId = String(env.GMAIL_CLIENT_ID || "").trim();
  const clientSecret = String(env.GMAIL_CLIENT_SECRET || "").trim();
  const refreshToken = String(env.GMAIL_REFRESH_TOKEN || "").trim();
  const from = String(env.GMAIL_FROM || env.GMAIL_USER || "").trim();

  if (!clientId || !clientSecret || !refreshToken || !from) {
    throw new Error(
      "Email is not configured. Set RESEND_API_KEY (easy) or GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, GMAIL_REFRESH_TOKEN and GMAIL_FROM (send from your Gmail)."
    );
  }

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });
  if (!tokenRes.ok) {
    throw new Error(`Gmail OAuth failed (${tokenRes.status}): ${await tokenRes.text()}`);
  }
  const { access_token: accessToken } = await tokenRes.json();

  const raw = [
    `From: Baonote <${from}>`,
    `To: ${to}`,
    `Subject: ${subject}`,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=UTF-8",
    "",
    text,
  ].join("\r\n");

  const sendRes = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ raw: base64UrlEncode(raw) }),
  });
  if (!sendRes.ok) {
    throw new Error(`Gmail send failed (${sendRes.status}): ${await sendRes.text()}`);
  }
};

export const sendOtpEmail = async (env, { to, username, otp, purpose }) => {
  const subject = `${otp} is your Baonote code`;
  const text = buildText({ username, otp, purpose });

  if (String(env.RESEND_API_KEY || "").trim()) {
    await sendViaResend(env, { to, subject, text });
  } else {
    await sendViaGmail(env, { to, subject, text });
  }
};

import nodemailer from "nodemailer";

const asText = (value) => (typeof value === "string" ? value.trim() : "");

let transporter = null;

const getTransporter = () => {
  if (transporter) return transporter;

  const user = asText(process.env.MAIL_USER);
  const pass = asText(process.env.MAIL_PASS);

  if (!user || !pass) {
    throw new Error(
      "Email is not configured. Set MAIL_USER and MAIL_PASS (Gmail app password) in the backend environment."
    );
  }

  transporter = nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth: { user, pass },
  });

  return transporter;
};

export const sendMail = async ({ to, subject, text, html }) => {
  const from =
    asText(process.env.MAIL_FROM) || asText(process.env.MAIL_USER);

  await getTransporter().sendMail({
    from: `Baonote <${from}>`,
    to,
    subject,
    text,
    html,
  });
};

export const sendOtpEmail = async ({ to, username, otp, purpose }) => {
  const isReset = purpose === "reset";
  const title = isReset ? "Reset your password" : "Verify your email";
  const intro = isReset
    ? "Use this code to reset your Baonote password."
    : "Use this code to verify your Baonote account.";
  const safeName = username || "there";

  const text = [
    `Hi ${safeName},`,
    "",
    intro,
    "",
    `Your code: ${otp}`,
    "",
    "This code expires in 10 minutes.",
    "If you didn't request this, you can ignore this email.",
  ].join("\n");

  const html = `
  <div style="margin:0;padding:32px 16px;background:#f6f6f7;font-family:Inter,Arial,sans-serif;color:#1c1c1e;">
    <div style="max-width:480px;margin:0 auto;background:#ffffff;border:1px solid #e7e7ea;border-radius:16px;padding:28px;">
      <p style="margin:0 0 18px;font-size:14px;color:#6b6b73;letter-spacing:0.02em;">Baonote</p>
      <h1 style="margin:0 0 10px;font-size:22px;line-height:1.3;font-weight:600;color:#1c1c1e;">${title}</h1>
      <p style="margin:0 0 20px;font-size:14px;line-height:1.7;color:#4b4b52;">Hi ${safeName},<br>${intro}</p>
      <div style="margin:0 0 20px;padding:16px 18px;border-radius:12px;background:#f3f3f5;border:1px solid #e7e7ea;text-align:center;">
        <span style="display:inline-block;font-size:30px;line-height:1;letter-spacing:0.28em;font-weight:700;color:#1c1c1e;">${otp}</span>
      </div>
      <p style="margin:0;font-size:13px;line-height:1.7;color:#6b6b73;">This code expires in 10 minutes. If you didn't request this, you can safely ignore this email.</p>
    </div>
  </div>`;

  await sendMail({ to, subject: `${otp} is your Baonote code`, text, html });
};

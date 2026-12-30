import { useEffect, useState } from "react";
import api from "../api/axios.js";

const logo = "/logo.png";

const COPY = {
  login: { title: "Log in", sub: "Welcome back.", button: "Log in" },
  register: { title: "Create account", sub: "Just a few details.", button: "Create account" },
  verify: { title: "Check your email", sub: "Enter the 6-digit code we sent you.", button: "Verify" },
  forgot: { title: "Forgot password", sub: "We'll send a reset code.", button: "Send code" },
  reset: { title: "New password", sub: "Enter the code and your new password.", button: "Reset password" },
};

const inputCls =
  "w-full h-[42px] rounded-lg bg-[#1f1f22] border border-[#34343a] px-3.5 text-[14px] text-[#ececf1] placeholder-[#777781] outline-none transition-colors focus:border-[#c45fd2] focus:bg-[#222226]";

const SLOW_NOTICE_MS = 6000;

function getErrorMessage(err) {
  if (err.response) {
    const { status, data } = err.response;
    console.error("Auth request failed:", status, err.config?.baseURL + err.config?.url, data);
    if (typeof data?.message === "string" && data.message) return data.message;
    if (status === 404) return "Server not found. Check VITE_API_URL.";
    if (status === 502 || status === 503 || status === 504) return `Server is waking up (${status}). Try again in a moment.`;
    return `Something went wrong (${status}).`;
  }
  if (err.request) return "Can't reach the server. Check your connection.";
  return err.message || "Something went wrong.";
}

export default function AuthPage({ onAuthSuccess }) {
  const [mode, setMode] = useState("login");
  const [form, setForm] = useState({ name: "", email: "", password: "", otp: "", newPassword: "" });
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);
  const [slow, setSlow] = useState(false);

  const c = COPY[mode];
  const isRegister = mode === "register";
  const isLogin = mode === "login";
  const isVerify = mode === "verify";
  const isForgot = mode === "forgot";
  const isReset = mode === "reset";

  useEffect(() => {
    if (!loading) { setSlow(false); return undefined; }
    const timer = setTimeout(() => setSlow(true), SLOW_NOTICE_MS);
    return () => clearTimeout(timer);
  }, [loading]);

  // Wake the backend as soon as the auth page opens (Render free tier sleeps).
  useEffect(() => {
    api.get("/health").catch(() => {});
  }, []);

  const onChange = (e) => {
    setError("");
    setNotice("");
    const { name, value } = e.target;
    setForm((f) => ({ ...f, [name]: name === "otp" ? value.replace(/\D/g, "").slice(0, 6) : value }));
  };

  const go = (nextMode) => { setMode(nextMode); setError(""); setNotice(""); };

  const validate = () => {
    const email = form.email.trim();
    if ((isRegister || isLogin || isForgot) && !/^\S+@\S+\.\S+$/.test(email)) return "Enter a valid email.";
    if (isRegister && !form.name.trim()) return "Enter your name.";
    if ((isRegister || isLogin) && form.password.length < 8) return "Password must be at least 8 characters.";
    if ((isVerify || isReset) && !/^\d{6}$/.test(form.otp.trim())) return "Enter the 6-digit code.";
    if (isReset && form.newPassword.length < 8) return "New password must be at least 8 characters.";
    return "";
  };

  const onSubmit = async (e) => {
    e.preventDefault();
    if (loading) return;
    const msg = validate();
    if (msg) { setError(msg); return; }

    setLoading(true);
    setError("");
    setNotice("");
    const email = form.email.trim().toLowerCase();

    try {
      if (isRegister) {
        await api.post("/auth/register", { username: form.name.trim(), email, password: form.password });
        setNotice("Code sent to your email.");
        setMode("verify");
        return;
      }

      if (isVerify) {
        const res = await api.post("/auth/verify-email", { email, otp: form.otp.trim() });
        const accessToken = res.data?.data?.accessToken;
        if (!accessToken) { setNotice(res.data?.message || "Email verified. Please log in."); setMode("login"); return; }
        localStorage.setItem("accessToken", accessToken);
        onAuthSuccess?.(res.data.data);
        return;
      }

      if (isForgot) {
        const res = await api.post("/auth/forgot-password", { email });
        setNotice(res.data?.message || "If that account exists, a code was sent.");
        setMode("reset");
        return;
      }

      if (isReset) {
        await api.post("/auth/reset-password", { email, otp: form.otp.trim(), newPassword: form.newPassword });
        setForm((f) => ({ ...f, password: "", otp: "", newPassword: "" }));
        setNotice("Password updated. Log in below.");
        setMode("login");
        return;
      }

      const res = await api.post("/auth/login", { email, password: form.password });
      const accessToken = res.data?.data?.accessToken;
      if (!accessToken) throw new Error("No login token received. Please try again.");
      localStorage.setItem("accessToken", accessToken);
      onAuthSuccess?.(res.data.data);
    } catch (err) {
      const status = err.response?.status;
      if (isLogin && status === 403) {
        setNotice("Email not verified. Enter the code we sent you.");
        setMode("verify");
        try { await api.post("/auth/resend-otp", { email }); } catch { /* ignore */ }
        return;
      }
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const resendCode = async () => {
    if (loading) return;
    const email = form.email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(email)) { setError("Enter your email first."); return; }
    setLoading(true); setError(""); setNotice("");
    try {
      const endpoint = isReset ? "/auth/forgot-password" : "/auth/resend-otp";
      const res = await api.post(endpoint, { email });
      setNotice(res.data?.message || "A new code was sent.");
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="h-[100dvh] w-full overflow-y-auto bg-canvas font-sans text-text">
      <div className="flex min-h-full w-full items-center justify-center p-4 sm:p-6">
        <div className="grid w-full max-w-[820px] overflow-hidden rounded-2xl border border-[#2d2d32] bg-[#1e1e21] shadow-[0_16px_48px_rgba(0,0,0,0.32)] md:grid-cols-[300px_1fr]">

          {/* BRAND */}
          <div className="relative flex flex-col justify-between border-b border-[#2d2d32] bg-[#1a1a1d] px-7 py-8 md:min-h-[460px] md:border-b-0 md:border-r md:px-8 md:py-10">
            <div className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full border border-[#c026d3]/20" />
            <div className="pointer-events-none absolute bottom-10 left-6 h-20 w-20 rounded-full bg-[#d946ef]/[0.07]" />

            <div className="relative">
              <div className="flex items-center gap-3">
                <img src={logo} alt="Baonote" draggable={false} className="h-10 w-10 rounded-xl object-cover ring-1 ring-[#3a3a40]" />
                <span className="text-[15px] font-medium tracking-[-0.01em] text-[#f2f2f5]">Baonote</span>
              </div>

              <div className="mt-12 md:mt-20">
                <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-[#c46fcc]">Your workspace</p>
                <h1 className="mt-4 max-w-[220px] text-[28px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#f3f3f6]">
                  Think it through, on a board.
                </h1>
                <p className="mt-4 max-w-[230px] text-[13px] leading-6 text-[#8f8f98]">
                  Notes, plans, and ideas. All in one place.
                </p>
              </div>
            </div>

            <p className="relative mt-10 hidden text-[12px] text-[#6f6f78] md:block">Simple. Private. Yours.</p>
          </div>

          {/* FORM */}
          <div className="flex items-center px-6 py-8 sm:px-10 md:px-12 md:py-10">
            <form onSubmit={onSubmit} noValidate className="mx-auto w-full max-w-[340px]">
              <h2 className="text-[24px] font-semibold tracking-[-0.01em] text-[#f3f3f6]">{c.title}</h2>
              <p className="mt-1.5 text-[13px] text-[#8f8f98]">{c.sub}</p>

              {(isVerify || isReset) && form.email.trim() && (
                <p className="mt-4 text-[12px] text-[#a8a8b0]">
                  Sent to <span className="text-[#e3b8ea]">{form.email.trim()}</span>
                </p>
              )}

              <div className="mt-6 space-y-3">
                {isRegister && (
                  <label className="block">
                    <span className="mb-1.5 block text-[12px] text-[#a6a6ae]">Name</span>
                    <input type="text" name="name" placeholder="Your name" aria-label="Name" autoComplete="name" value={form.name} onChange={onChange} className={inputCls} />
                  </label>
                )}

                {(isLogin || isRegister || isForgot || isVerify || isReset) && (
                  <label className="block">
                    <span className="mb-1.5 block text-[12px] text-[#a6a6ae]">Email</span>
                    <input type="email" name="email" placeholder="you@example.com" aria-label="Email" autoComplete="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} inputMode="email" value={form.email} onChange={onChange} className={inputCls} />
                  </label>
                )}

                {(isLogin || isRegister) && (
                  <label className="block">
                    <div className="mb-1.5 flex items-center justify-between gap-3">
                      <span className="block text-[12px] text-[#a6a6ae]">Password</span>
                      {isLogin && (
                        <button type="button" onClick={() => go("forgot")} className="text-[12px] text-[#d07ada] transition-colors hover:text-[#e8a8f0]">
                          Forgot password?
                        </button>
                      )}
                    </div>
                    <input type="password" name="password" placeholder={isRegister ? "At least 8 characters" : "Your password"} aria-label="Password" autoComplete={isRegister ? "new-password" : "current-password"} value={form.password} onChange={onChange} className={inputCls} />
                  </label>
                )}

                {(isVerify || isReset) && (
                  <label className="block">
                    <span className="mb-1.5 block text-[12px] text-[#a6a6ae]">Code</span>
                    <input type="text" name="otp" placeholder="6-digit code" aria-label="Verification code" autoComplete="one-time-code" inputMode="numeric" value={form.otp} onChange={onChange} className={`${inputCls} tracking-[0.22em] placeholder:tracking-normal`} />
                  </label>
                )}

                {isReset && (
                  <label className="block">
                    <span className="mb-1.5 block text-[12px] text-[#a6a6ae]">New password</span>
                    <input type="password" name="newPassword" placeholder="At least 8 characters" aria-label="New password" autoComplete="new-password" value={form.newPassword} onChange={onChange} className={inputCls} />
                  </label>
                )}
              </div>

              {error && (
                <p role="alert" className="mt-4 rounded-lg border border-[#4a2c33] bg-[#2a1d21] px-3 py-2.5 text-[13px] leading-5 text-[#efb4bf]">
                  {error}
                </p>
              )}

              {notice && !error && (
                <p className="mt-4 rounded-lg border border-[#3d2842] bg-[#251a28] px-3 py-2.5 text-[13px] leading-5 text-[#e8cceb]">
                  {notice}
                </p>
              )}

              {loading && slow && (
                <p className="mt-3 text-[12px] text-[#8f8f98]">Server is waking up, this can take a moment…</p>
              )}

              <button type="submit" disabled={loading} className="mt-5 inline-flex h-[42px] w-full items-center justify-center rounded-lg bg-[#c026d3] px-4 text-[14px] font-medium text-white transition-colors hover:bg-[#d946ef] disabled:cursor-not-allowed disabled:opacity-60">
                {loading ? "Please wait..." : c.button}
              </button>

              {(isVerify || isReset) && (
                <div className="mt-4 flex items-center justify-between gap-3 text-[12px]">
                  <button type="button" onClick={resendCode} disabled={loading} className="text-[#d07ada] transition-colors hover:text-[#e8a8f0] disabled:opacity-60">
                    Resend code
                  </button>
                  <button type="button" onClick={() => go("login")} className="text-[#8f8f98] transition-colors hover:text-[#ececf1]">
                    Back to log in
                  </button>
                </div>
              )}

              {isForgot && (
                <p className="mt-5 text-center text-[13px] text-[#8f8f98]">
                  <button type="button" onClick={() => go("login")} className="text-[#d07ada] transition-colors hover:text-[#e8a8f0]">
                    Back to log in
                  </button>
                </p>
              )}

              {(isLogin || isRegister) && (
                <p className="mt-6 text-center text-[13px] text-[#8f8f98]">
                  {isRegister ? "Already have an account?" : "No account?"}{" "}
                  <button type="button" onClick={() => go(isRegister ? "login" : "register")} className="text-[#d889e2] underline decoration-[#6b3a72] underline-offset-4 transition-colors hover:text-[#f0c4f6]">
                    {isRegister ? "Log in" : "Create one"}
                  </button>
                </p>
              )}

              {isVerify && (
                <p className="mt-5 text-center text-[12px] text-[#8f8f98]">
                  Wrong email?{" "}
                  <button type="button" onClick={() => go("register")} className="text-[#d07ada] transition-colors hover:text-[#e8a8f0]">
                    Start over
                  </button>
                </p>
              )}
            </form>
          </div>
        </div>

        <p className="mt-4 text-center text-[11px] text-[#66666e]">Private to your account.</p>
      </div>
    </div>
  );
}

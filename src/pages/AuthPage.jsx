import { useEffect, useState } from "react";
import api from "../api/axios.js";

const logo = "/logo.png";

const COPY = {
  login: {
    title: "Welcome back",
    sub: "Log in to pick up where you left off.",
    button: "Log in",
  },
  register: {
    title: "Create your account",
    sub: "A calm space for your notes and boards.",
    button: "Create account",
  },
  verify: {
    title: "Check your email",
    sub: "We sent a 6-digit code to confirm your address.",
    button: "Verify and continue",
  },
  forgot: {
    title: "Reset your password",
    sub: "Enter your email and we'll send you a code.",
    button: "Send reset code",
  },
  reset: {
    title: "Choose a new password",
    sub: "Enter the code from your email and a new password.",
    button: "Set new password",
  },
};

const inputCls =
  "w-full h-[44px] md:h-[42px] rounded-xl bg-[#232325] border border-[#343438] px-3.5 text-base md:text-[14px] text-[#f2f2f3] placeholder-[#7e7e86] outline-none transition-colors focus:border-[#b08a9a] focus:bg-[#252527]";

// How long a request may take before we tell the user the server is probably waking up
// (free hosting puts the backend to sleep when idle)
const SLOW_NOTICE_MS = 6000;

function getErrorMessage(err) {
  if (err.response) {
    const { status, data } = err.response;
    // our backend always sends { message }; anything else came from somewhere else
    // (a wrong address, a sleeping or crashed host), so show the status to make it diagnosable
    console.error("Auth request failed:", status, err.config?.baseURL + err.config?.url, data);
    if (typeof data?.message === "string" && data.message) return data.message;
    if (status === 404) {
      return "Server not found at the API address (404). Check VITE_API_URL points to your backend.";
    }
    if (status === 502 || status === 503 || status === 504) {
      return `The server is not responding (${status}). It may be starting up, so try again in a minute.`;
    }
    return `Unexpected server response (${status}). Please try again.`;
  }
  if (err.request) {
    return "Can't reach the server. Check your internet connection and try again.";
  }
  return err.message || "Something went wrong.";
}

export default function AuthPage({ onAuthSuccess }) {
  const [mode, setMode] = useState("login");
  const [form, setForm] = useState({
    name: "",
    email: "",
    password: "",
    otp: "",
    newPassword: "",
  });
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
    if (!loading) {
      setSlow(false);
      return undefined;
    }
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
    setForm((f) => ({
      ...f,
      [name]: name === "otp" ? value.replace(/\D/g, "").slice(0, 6) : value,
    }));
  };

  const go = (nextMode) => {
    setMode(nextMode);
    setError("");
    setNotice("");
  };

  const validate = () => {
    const email = form.email.trim();
    if ((isRegister || isLogin || isForgot) && !/^\S+@\S+\.\S+$/.test(email)) {
      return "Enter a valid email.";
    }
    if (isRegister && !form.name.trim()) {
      return "Please enter your name.";
    }
    if ((isRegister || isLogin) && form.password.length < 8) {
      return "Password must be at least 8 characters.";
    }
    if ((isVerify || isReset) && !/^\d{6}$/.test(form.otp.trim())) {
      return "Enter the 6-digit code from your email.";
    }
    if (isReset && form.newPassword.length < 8) {
      return "New password must be at least 8 characters.";
    }
    return "";
  };

  const onSubmit = async (e) => {
    e.preventDefault();
    if (loading) return;

    const msg = validate();
    if (msg) {
      setError(msg);
      return;
    }

    setLoading(true);
    setError("");
    setNotice("");

    const email = form.email.trim().toLowerCase();

    try {
      if (isRegister) {
        await api.post("/auth/register", {
          username: form.name.trim(),
          email,
          password: form.password,
        });
        setNotice("We sent a 6-digit code to your email.");
        setMode("verify");
        return;
      }

      if (isVerify) {
        const res = await api.post("/auth/verify-email", {
          email,
          otp: form.otp.trim(),
        });
        const accessToken = res.data?.data?.accessToken;
        if (!accessToken) {
          // already verified case
          setNotice(res.data?.message || "Email verified. Please log in.");
          setMode("login");
          return;
        }
        localStorage.setItem("accessToken", accessToken);
        onAuthSuccess?.(res.data.data);
        return;
      }

      if (isForgot) {
        const res = await api.post("/auth/forgot-password", { email });
        setNotice(res.data?.message || "If that account exists, a reset code was sent.");
        setMode("reset");
        return;
      }

      if (isReset) {
        await api.post("/auth/reset-password", {
          email,
          otp: form.otp.trim(),
          newPassword: form.newPassword,
        });
        setForm((f) => ({ ...f, password: "", otp: "", newPassword: "" }));
        setNotice("Password updated. You can log in now.");
        setMode("login");
        return;
      }

      // login
      const res = await api.post("/auth/login", {
        email,
        password: form.password,
      });
      const accessToken = res.data?.data?.accessToken;
      if (!accessToken) {
        throw new Error("The server did not send a login token. Please try again.");
      }
      localStorage.setItem("accessToken", accessToken);
      onAuthSuccess?.(res.data.data);
    } catch (err) {
      const status = err.response?.status;
      const message = getErrorMessage(err);
      // If they try to log in but aren't verified, move them to verification.
      if (isLogin && status === 403) {
        setNotice("Your email isn't verified yet. Enter the code we sent you, or request a new one.");
        setMode("verify");
        // Try to send a fresh code automatically (best-effort).
        try { await api.post("/auth/resend-otp", { email }); } catch { /* ignore */ }
        return;
      }
      setError(message);
    } finally {
      setLoading(false);
    }
  };

  const resendCode = async () => {
    if (loading) return;
    const email = form.email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(email)) {
      setError("Enter your email first so we know where to send the code.");
      return;
    }
    setLoading(true);
    setError("");
    setNotice("");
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

  const switchAuthMode = () => {
    go(isRegister ? "login" : "register");
  };

  return (
    // body is overflow-hidden app-wide, so this wrapper must scroll itself:
    // otherwise the button is unreachable on short screens / with the keyboard open
    <div className="h-[100dvh] w-full overflow-y-auto bg-[#171718] text-[#f2f2f3]">
      <div className="flex min-h-full w-full items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-[860px]">
          <div className="grid w-full overflow-hidden rounded-[28px] border border-[#2a2a2d] bg-[#1c1c1e] shadow-[0_20px_60px_rgba(0,0,0,0.35)] md:grid-cols-[320px_1fr]">
            {/* LEFT / BRAND PANEL */}
            <div className="relative flex min-h-[220px] flex-col justify-between border-b border-[#2a2a2d] bg-[#202022] px-7 py-8 md:min-h-[520px] md:border-b-0 md:border-r md:px-9 md:py-10">
              <div className="absolute right-6 top-6 h-16 w-16 rounded-full border border-[#343438] md:h-24 md:w-24" />
              <div className="absolute bottom-8 left-8 h-10 w-10 rounded-full bg-[#2a2a2d]" />

              <div className="relative">
                <div className="flex items-center gap-3">
                  <img
                    src={logo}
                    alt="Baonote"
                    draggable={false}
                    className="h-11 w-11 rounded-[14px] object-cover ring-1 ring-[#3a3a3e]"
                  />
                  <span className="text-[15px] font-medium tracking-[0.01em] text-[#f2f2f3]">
                    Baonote
                  </span>
                </div>

                <div className="mt-10 md:mt-20">
                  <p className="text-[12px] font-medium uppercase tracking-[0.18em] text-[#9a8a90]">
                    A quieter workspace
                  </p>
                  <h1 className="mt-4 max-w-[240px] text-[30px] font-semibold leading-[1.15] tracking-[-0.02em] text-[#f5f5f5] md:text-[34px]">
                    Notes, boards, and plans in one place.
                  </h1>
                  <p className="mt-4 max-w-[250px] text-[14px] leading-7 text-[#a1a1a8]">
                    Think clearly, map ideas, and keep your work close without the noise.
                  </p>
                </div>
              </div>

              <div className="relative mt-10 hidden md:block">
                <div className="flex items-center gap-3 text-[12px] text-[#8b8b92]">
                  <span className="inline-block h-px w-8 bg-[#3a3a3e]" />
                  <span>Built for focus</span>
                </div>
              </div>
            </div>

            {/* FORM SIDE */}
            <div className="flex items-center px-5 py-7 sm:px-8 md:px-12 md:py-10">
              <form
                onSubmit={onSubmit}
                noValidate
                className="mx-auto w-full max-w-[360px]"
              >
                <p className="text-[12px] font-medium uppercase tracking-[0.16em] text-[#9a8a90]">
                  {isLogin || isRegister ? "Account" : "Account help"}
                </p>
                <h2 className="mt-3 text-[28px] font-semibold tracking-[-0.02em] text-[#f5f5f5]">
                  {c.title}
                </h2>
                <p className="mt-2 text-[14px] leading-6 text-[#9d9da5]">{c.sub}</p>

                <div className="mt-7 space-y-3.5">
                  {isRegister && (
                    <label className="block">
                      <span className="mb-1.5 block text-[12px] text-[#b4b4bb]">Name</span>
                      <input
                        type="text"
                        name="name"
                        placeholder="Your name"
                        aria-label="Name"
                        autoComplete="name"
                        value={form.name}
                        onChange={onChange}
                        className={inputCls}
                      />
                    </label>
                  )}

                  {(isLogin || isRegister || isForgot || isVerify || isReset) && (
                    <label className="block">
                      <span className="mb-1.5 block text-[12px] text-[#b4b4bb]">Email</span>
                      <input
                        type="email"
                        name="email"
                        placeholder="you@example.com"
                        aria-label="Email"
                        autoComplete="email"
                        autoCapitalize="none"
                        autoCorrect="off"
                        spellCheck={false}
                        inputMode="email"
                        value={form.email}
                        onChange={onChange}
                        className={inputCls}
                      />
                    </label>
                  )}

                  {(isLogin || isRegister) && (
                    <label className="block">
                      <div className="mb-1.5 flex items-center justify-between gap-3">
                        <span className="block text-[12px] text-[#b4b4bb]">Password</span>
                        {isLogin && (
                          <button
                            type="button"
                            onClick={() => go("forgot")}
                            className="text-[12px] text-[#c8aeb8] transition-colors hover:text-[#e1ccd4]"
                          >
                            Forgot password?
                          </button>
                        )}
                      </div>
                      <input
                        type="password"
                        name="password"
                        placeholder={isRegister ? "At least 8 characters" : "Your password"}
                        aria-label="Password"
                        autoComplete={isRegister ? "new-password" : "current-password"}
                        value={form.password}
                        onChange={onChange}
                        className={inputCls}
                      />
                    </label>
                  )}

                  {(isVerify || isReset) && (
                    <label className="block">
                      <span className="mb-1.5 block text-[12px] text-[#b4b4bb]">Verification code</span>
                      <input
                        type="text"
                        name="otp"
                        placeholder="6-digit code"
                        aria-label="Verification code"
                        autoComplete="one-time-code"
                        inputMode="numeric"
                        value={form.otp}
                        onChange={onChange}
                        className={`${inputCls} tracking-[0.28em] placeholder:tracking-normal`}
                      />
                    </label>
                  )}

                  {isReset && (
                    <label className="block">
                      <span className="mb-1.5 block text-[12px] text-[#b4b4bb]">New password</span>
                      <input
                        type="password"
                        name="newPassword"
                        placeholder="At least 8 characters"
                        aria-label="New password"
                        autoComplete="new-password"
                        value={form.newPassword}
                        onChange={onChange}
                        className={inputCls}
                      />
                    </label>
                  )}
                </div>

                {error && (
                  <p
                    role="alert"
                    className="mt-4 rounded-xl border border-[#4a2f35] bg-[#2a1d20] px-3.5 py-3 text-[13px] leading-6 text-[#f0b8c2]"
                  >
                    {error}
                  </p>
                )}

                {notice && !error && (
                  <p className="mt-4 rounded-xl border border-[#34383d] bg-[#202326] px-3.5 py-3 text-[13px] leading-6 text-[#d7dbe0]">
                    {notice}
                  </p>
                )}

                {loading && slow && (
                  <p className="mt-4 text-[13px] leading-6 text-[#a7a7ae]">
                    The server is waking up. Free hosting can take up to a minute on the first request.
                  </p>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="mt-5 inline-flex h-[44px] w-full items-center justify-center rounded-xl bg-[#c9a3b1] px-4 text-[14px] font-medium text-[#1d1a1b] transition-colors hover:bg-[#d6b4c1] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {loading ? "Please wait..." : c.button}
                </button>

                {(isVerify || isReset) && (
                  <div className="mt-4 flex items-center justify-between gap-3 text-[12px]">
                    <button
                      type="button"
                      onClick={resendCode}
                      disabled={loading}
                      className="text-[#c8aeb8] transition-colors hover:text-[#e1ccd4] disabled:opacity-60"
                    >
                      Resend code
                    </button>
                    <button
                      type="button"
                      onClick={() => go("login")}
                      className="text-[#9d9da5] transition-colors hover:text-[#f2f2f3]"
                    >
                      Back to log in
                    </button>
                  </div>
                )}

                {isForgot && (
                  <p className="mt-5 text-center text-[13px] text-[#9d9da5]">
                    Remembered it?{" "}
                    <button
                      type="button"
                      onClick={() => go("login")}
                      className="text-[#d8c0c9] underline decoration-[#5b4a50] underline-offset-4 transition-colors hover:text-[#f0dde4]"
                    >
                      Back to log in
                    </button>
                  </p>
                )}

                {(isLogin || isRegister) && (
                  <p className="mt-6 text-center text-[13px] text-[#9d9da5]">
                    {isRegister ? "Already have an account?" : "Don't have an account?"}{" "}
                    <button
                      type="button"
                      onClick={switchAuthMode}
                      className="text-[#d8c0c9] underline decoration-[#5b4a50] underline-offset-4 transition-colors hover:text-[#f0dde4]"
                    >
                      {isRegister ? "Log in" : "Create one"}
                    </button>
                  </p>
                )}

                {isVerify && (
                  <p className="mt-6 text-center text-[13px] text-[#9d9da5]">
                    Wrong email?{" "}
                    <button
                      type="button"
                      onClick={() => go("register")}
                      className="text-[#d8c0c9] underline decoration-[#5b4a50] underline-offset-4 transition-colors hover:text-[#f0dde4]"
                    >
                      Start over
                    </button>
                  </p>
                )}
              </form>
            </div>
          </div>

          <p className="mt-4 text-center text-[12px] text-[#77777e]">
            Your boards stay private to your account.
          </p>
        </div>
      </div>
    </div>
  );
}

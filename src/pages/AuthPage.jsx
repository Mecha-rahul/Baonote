import { useEffect, useState } from "react";
import api from "../api/axios.js";

const logo = "/logo.png";

// Decoration positions relative to the main card
const DECOR = [
];

const COPY = {
  login: {
    title: "Welcome back",
    sub: "Log in to continue to your boards.",
    button: "Log in",
    switchText: "Don't have an account?",
    switchLink: "Register",
  },
  register: {
    title: "Create your account",
    sub: "Start planning on your boards.",
    button: "Register",
    switchText: "Already have an account?",
    switchLink: "Log in",
  },
};

// text-base on phones: iOS Safari zooms the whole page when an input under 16px is focused
const inputCls =
  "w-full h-[44px] md:h-[40px] rounded-lg bg-[#222224] border border-[#333336] px-3 text-base md:text-sm text-white placeholder-neutral-500 outline-none focus:border-fuchsia-500";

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
  });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [slow, setSlow] = useState(false);

  const c = COPY[mode];
  const isRegister = mode === "register";

  useEffect(() => {
    if (!loading) {
      setSlow(false);
      return undefined;
    }
    const timer = setTimeout(() => setSlow(true), SLOW_NOTICE_MS);
    return () => clearTimeout(timer);
  }, [loading]);

  const onChange = (e) => {
    setError("");
    setForm((f) => ({
      ...f,
      [e.target.name]: e.target.value,
    }));
  };

  const switchMode = () => {
    setMode(isRegister ? "login" : "register");
    setError("");
  };

  const validate = () => {
    if (isRegister && !form.name.trim()) {
      return "Please enter your name.";
    }

    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) {
      return "Enter a valid email.";
    }

    if (form.password.length < 8) {
      return "Password must be at least 8 characters.";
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

    const email = form.email.trim().toLowerCase();
    let registered = false;

    try {
      if (isRegister) {
        // the backend field is called `username`; the UI just says "Name"
        await api.post("/auth/register", {
          username: form.name.trim(),
          email,
          password: form.password,
        });
        registered = true;
      }

      // register does not return a session, so register = create account, then log in
      const res = await api.post("/auth/login", {
        email,
        password: form.password,
      });

      const accessToken = res.data?.data?.accessToken;
      if (!accessToken) {
        throw new Error("The server did not send a login token. Please try again.");
      }

      // same key that src/api/axios.js and App.jsx read
      localStorage.setItem("accessToken", accessToken);
      onAuthSuccess?.(res.data.data);
    } catch (err) {
      if (registered) {
        // the account exists now, so send them to the login form instead of a dead end
        setMode("login");
        setError("Account created, but we couldn't log you in. Please log in.");
      } else {
        setError(getErrorMessage(err));
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    // body is overflow-hidden app-wide, so this wrapper must scroll itself:
    // otherwise the button is unreachable on short screens / with the keyboard open
    // same colour as the card: the page and the card read as one surface
    <div className="h-[100dvh] w-full overflow-y-auto bg-[#1c1c1e]">
      <div className="flex min-h-full w-full items-center justify-center p-3 sm:p-6">

        {/* MAIN CARD */}
        <div
          className="
            relative
            flex
            w-full
            max-w-[785px]
            min-h-[440px]
            md:h-[440px]
            flex-col
            md:block
            bg-[#1c1c1e]
            overflow-hidden
            shrink-0
          "
        >

          {/* LAYER 0: LEFT PANEL BACKGROUND */}
          <div
            className="
              hidden
              md:absolute
              md:left-0
              md:top-0
              md:block
              md:h-full
              md:w-[262px]
              md:rounded-tr-[200px]
              md:rounded-br-[200px]
              bg-[#262628]
              z-0
            "
          />

          {/* LAYER 1 & 2: DECORATIONS */}
          {DECOR.map((d, i) => (
            <img
              key={i}
              src={d.src}
              alt=""
              draggable={false}
              className="
                pointer-events-none
                select-none
                absolute
                max-w-none
              "
              style={{
                left: d.left,
                top: d.top,
                width: d.w,
                height: "auto",
                zIndex: d.z,
              }}
            />
          ))}

          {/* LAYER 3: LEFT PANEL CONTENT */}
          <div
            className="
              relative
              w-full
              min-h-[180px]
              py-5
              md:absolute
              md:left-0
              md:top-0
              md:h-full
              md:w-[262px]
              md:min-h-0
              md:py-0
              flex
              flex-col
              items-center
              justify-center
              text-center
              px-5
              md:px-8
              z-10
            "
          >
            <img
              src={logo}
              alt="Baonote"
              draggable={false}
              className="
                w-[72px]
                h-[72px]
                md:w-[110px]
                md:h-[110px]
                rounded-[22px]
                object-cover
              "
            />

            <h1 className="mt-3 text-[22px] md:mt-5 md:text-[28px] font-semibold text-white">
              Baonote
            </h1>

            <p className="mt-2 max-w-[280px] text-[12px] md:mt-6 md:text-[13px] leading-snug text-neutral-400">
              A creative planning workspace for developers and students.
            </p>
          </div>


          {/* FORM */}
          <form
            onSubmit={onSubmit}
            noValidate
            className="
              relative
              w-full
              px-5
              pb-6
              md:absolute
              md:left-[359px]
              md:top-[100px]
              md:w-[330px]
              md:px-0
              md:pb-0
              z-20
            "
          >
            <h2 className="text-[20px] font-semibold text-white">
              {c.title}
            </h2>

            <p className="mt-1 text-[12px] text-neutral-400">
              {c.sub}
            </p>

            {/* INPUTS */}
            <div className="mt-7 space-y-3">

              {isRegister && (
                <input
                  type="text"
                  name="name"
                  placeholder="Name"
                  aria-label="Name"
                  autoComplete="name"
                  value={form.name}
                  onChange={onChange}
                  className={inputCls}
                />
              )}

              <input
                type="email"
                name="email"
                placeholder="Email"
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

              <input
                type="password"
                name="password"
                placeholder="Password (min 8 characters)"
                aria-label="Password"
                autoComplete={isRegister ? "new-password" : "current-password"}
                value={form.password}
                onChange={onChange}
                className={inputCls}
              />
            </div>

            {/* ERROR */}
            {error && (
              <p role="alert" className="mt-2 text-[12px] text-red-400">
                {error}
              </p>
            )}

            {/* SLOW SERVER NOTICE */}
            {loading && slow && (
              <p className="mt-2 text-[12px] text-neutral-400">
                The server is waking up. This can take up to a minute the first time.
              </p>
            )}

            {/* SUBMIT */}
            <button
              type="submit"
              disabled={loading}
              className="
                mt-3
                w-full
                h-[44px]
                md:h-[38px]
                rounded-lg
                bg-fuchsia-500
                text-sm
                font-medium
                text-white
                hover:bg-fuchsia-400
                disabled:opacity-60
                transition-colors
              "
            >
              {loading ? "Please wait..." : c.button}
            </button>

            {/* SWITCH LOGIN / REGISTER */}
            <p className="mt-4 text-center text-[12px] text-neutral-400">
              {c.switchText}{" "}

              <button
                type="button"
                onClick={switchMode}
                className="py-1 text-fuchsia-400 hover:underline"
              >
                {c.switchLink}
              </button>
            </p>
          </form>
        </div>
      </div>
    </div>
  );
}

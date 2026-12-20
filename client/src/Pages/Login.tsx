import { useEffect, useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import axios from "axios";
import { ArrowRight, Eye, EyeOff, FileUp, Repeat, Target, Wallet } from "lucide-react";
import { useAuth } from "../context/useAuth";
import { APP_NAME, DEMO_EMAIL, DEMO_PASSWORD } from "../config";
import { formatMoney } from "../lib/format";
import ThemeToggle from "../components/ThemeToggle";
import ServerWakeNotice from "../components/ServerWakeNotice";
import { wakeServer } from "../lib/api";

type Mode = "login" | "register";

const features = [
  { icon: Target, title: "Monthly budgets", text: "Limits per category, with a warning before you overspend." },
  { icon: Repeat, title: "Recurring payments", text: "Rent, salary and subscriptions recorded for you." },
  { icon: FileUp, title: "Statement import", text: "Bring in bank statements as CSV, Excel or PDF." },
];

const inputClass =
  "w-full rounded-lg border border-slate-300 bg-surface px-3 py-2.5 text-sm outline-none transition-colors focus:border-blue-500";

function Logo({ light = false }: { light?: boolean }) {
  return (
    <div className="flex items-center gap-2">
      <div
        className={`flex h-9 w-9 items-center justify-center rounded-lg ${
          light ? "bg-white/15 text-white" : "bg-blue-600 text-white"
        }`}
      >
        <Wallet size={20} />
      </div>
      <span className={`text-xl font-semibold ${light ? "text-white" : "text-slate-900"}`}>{APP_NAME}</span>
    </div>
  );
}

// the brand panel beside the form on large screens
function BrandPanel() {
  return (
    <aside className="relative hidden overflow-hidden bg-gradient-to-br from-blue-600 via-blue-700 to-indigo-800 p-10 text-white lg:flex lg:flex-col lg:justify-between xl:p-12">
      <div aria-hidden className="absolute -top-24 -right-24 h-80 w-80 rounded-full bg-white/10 blur-3xl" />
      <div aria-hidden className="absolute -bottom-32 -left-20 h-80 w-80 rounded-full bg-indigo-400/20 blur-3xl" />

      <Logo light />

      <div className="relative max-w-md space-y-7">
        <div>
          <h2 className="text-4xl mt-2 leading-tight font-semibold">Know where your money goes.</h2>
          <p className="mt-3 text-blue-100">
            Track income and spending, set budgets, and see your month at a glance.
          </p>
        </div>

        <ul className="space-y-3">
          {features.map(({ icon: Icon, title, text }) => (
            <li key={title} className="flex gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/15">
                <Icon size={18} />
              </span>
              <span>
                <span className="block font-medium">{title}</span>
                <span className="block text-sm text-blue-100">{text}</span>
              </span>
            </li>
          ))}
        </ul>

        {/* a small sample of the dashboard, for decoration */}
        <div aria-hidden className="max-w-xs rounded-xl border border-white/20 bg-white/10 p-4 backdrop-blur">
          <p className="text-xs text-blue-100">Net balance this month</p>
          <p className="mt-1 text-2xl font-semibold">{formatMoney(269341)}</p>
          <div className="mt-3 h-1.5 rounded-full bg-white/20">
            <div className="h-1.5 w-[48%] rounded-full bg-white" />
          </div>
          <p className="mt-2 text-xs text-blue-100">48% of income spent</p>
        </div>
      </div>

    </aside>
  );
}

export default function Login() {
  const { login, register } = useAuth();
  const navigate = useNavigate();
  const expired = useSearchParams()[0].get("expired") === "1";
  const [mode, setMode] = useState<Mode>("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  // start the API booting (it sleeps when idle) while the visitor reads the page
  useEffect(wakeServer, []);
  // while the visitor reads this page, fetch the dashboard's code, so logging in feels instant
  useEffect(() => {
    const timer = setTimeout(() => void import("./Dashboard"), 1000);
    return () => clearTimeout(timer);
  }, []);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    run(() => (mode === "login" ? login(email, password) : register(email, password, name.trim())));
  }

  async function run(action: () => Promise<void>) {
    setError("");
    setLoading(true);
    try {
      await action();
      navigate("/");
    } catch (err) {
      setError(
        axios.isAxiosError(err)
          ? err.response?.data?.error ?? "Could not reach the server"
          : "Something went wrong"
      );
    } finally {
      setLoading(false);
    }
  }

  function switchMode(next: Mode) {
    setMode(next);
    setError("");
  }

  return (
    // exactly one screen high; only on screens too short for the form does the form side scroll
    <div className="grid h-dvh overflow-hidden bg-slate-50 lg:grid-cols-2">
      <BrandPanel />

      <main className="relative flex overflow-y-auto px-4 py-6 sm:px-6">
        <div className="absolute top-4 right-4">
          <ThemeToggle />
        </div>

        {/* m-auto centres the form, and still lets it scroll from the top when it doesn't fit */}
        <div className="m-auto w-full max-w-sm">
          <div className="mb-6 lg:hidden">
            <Logo />
          </div>

          <h1 className="text-2xl font-semibold text-slate-900">
            {mode === "login" ? "Welcome back" : "Create your account"}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {mode === "login" ? "Log in to see your finances." : "Free, and it takes a few seconds."}
          </p>

          {expired && !error && (
            <p className="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
              Your session expired. Please log in again.
            </p>
          )}

          <ServerWakeNotice className="mt-4" />

          {/* log in / sign up switch, with a sliding highlight */}
          <div
            role="radiogroup"
            aria-label="Log in or sign up"
            className="relative mt-5 grid grid-cols-2 rounded-lg bg-slate-100 p-1"
          >
            <span
              aria-hidden
              className={`absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-md bg-surface shadow-sm transition-transform duration-300 ease-out ${
                mode === "register" ? "translate-x-full" : "translate-x-0"
              }`}
            />
            {(["login", "register"] as const).map((m) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={mode === m}
                onClick={() => switchMode(m)}
                className={`relative rounded-md py-1.5 text-sm font-medium transition-colors ${
                  mode === m ? "text-slate-900" : "text-slate-500 hover:text-slate-700"
                }`}
              >
                {m === "login" ? "Log in" : "Sign up"}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmit} className="mt-5 space-y-3.5">
            {mode === "register" && (
              <label className="block text-sm font-medium text-slate-700">
                Name
                <input
                  type="text"
                  autoComplete="name"
                  placeholder="What should we call you?"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  maxLength={50}
                  className={`${inputClass} mt-1`}
                />
              </label>
            )}

            <label className="block text-sm font-medium text-slate-700">
              Email
              <input
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className={`${inputClass} mt-1`}
              />
            </label>

            <label className="block text-sm font-medium text-slate-700">
              Password
              <span className="relative mt-1 block">
                <input
                  type={showPassword ? "text" : "password"}
                  autoComplete={mode === "login" ? "current-password" : "new-password"}
                  placeholder={mode === "register" ? "At least 8 characters" : ""}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={8}
                  className={`${inputClass} pr-10`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-400 hover:text-slate-600"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </span>
            </label>

            {error && <p className="text-sm text-red-600">{error}</p>}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg bg-blue-600 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-500 disabled:opacity-50"
            >
              {loading ? "Please wait..." : mode === "login" ? "Log in" : "Create account"}
            </button>
          </form>

          <div className="my-5 flex items-center gap-3 text-xs text-slate-400">
            <span className="h-px flex-1 bg-slate-200" />
            or
            <span className="h-px flex-1 bg-slate-200" />
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={() => run(() => login(DEMO_EMAIL, DEMO_PASSWORD))}
            className="group flex w-full items-center justify-between rounded-xl border border-slate-200 bg-surface px-4 py-3 text-left transition-colors hover:border-blue-500 disabled:opacity-50"
          >
            <span>
              <span className="block text-sm font-medium text-slate-900">Explore the demo</span>
              <span className="block text-xs text-slate-500">
                No sign-up needed. Shared sample data, reset every night, so feel free to change anything.
              </span>
            </span>
            <ArrowRight size={18} className="text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-blue-600" />
          </button>
        </div>
      </main>
    </div>
  );
}

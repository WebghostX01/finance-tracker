import { useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import axios from "axios";
import { AlertTriangle, Download, Monitor, Moon, Sun } from "lucide-react";
import { api } from "../lib/api";
import { CURRENCIES, getChosenCurrency, getCurrency, getRatesStatus, setCurrency, subscribeToCurrency } from "../lib/format";
import { DEMO_EMAIL } from "../config";
import { useAuth } from "../context/useAuth";
import { useTheme, type ThemeChoice } from "../context/useTheme";
import { useToast } from "../context/useToast";
import Select from "../components/Select";
import ConfirmDialog from "../components/ConfirmDialog";

const inputClass =
  "mt-1 w-full rounded-lg border border-slate-300 bg-surface px-3 py-2 text-sm outline-none focus:border-blue-500 disabled:opacity-50";
const primaryButton =
  "rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-inverse hover:bg-slate-800 disabled:opacity-40";

function errorMessage(err: unknown) {
  return axios.isAxiosError(err) ? err.response?.data?.error ?? "Could not reach the server" : "Something went wrong";
}

function Section({
  title,
  description,
  children,
  danger = false,
}: {
  title: string;
  description: string;
  children: ReactNode;
  danger?: boolean;
}) {
  return (
    <section
      className={`grid gap-4 rounded-xl border bg-surface p-6 md:grid-cols-3 md:gap-8 ${
        danger ? "border-red-200" : "border-slate-200"
      }`}
    >
      <div>
        <h2 className={`font-semibold ${danger ? "text-red-600" : "text-slate-900"}`}>{title}</h2>
        <p className="mt-1 text-sm text-slate-500">{description}</p>
      </div>
      <div className="md:col-span-2">{children}</div>
    </section>
  );
}

const themes: { value: ThemeChoice; label: string; icon: typeof Sun }[] = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
];

function ThemePicker() {
  const { theme, setTheme } = useTheme();
  return (
    <div role="radiogroup" aria-label="Theme" className="grid max-w-md grid-cols-3 gap-2">
      {themes.map(({ value, label, icon: Icon }) => (
        <button
          key={value}
          type="button"
          role="radio"
          aria-checked={theme === value}
          onClick={() => setTheme(value)}
          className={`flex flex-col items-center gap-1.5 rounded-lg border px-3 py-3 text-sm font-medium transition-colors ${
            theme === value
              ? "border-blue-600 bg-blue-50 text-slate-900"
              : "border-slate-200 text-slate-600 hover:bg-slate-50"
          }`}
        >
          <Icon size={18} />
          {label}
        </button>
      ))}
    </div>
  );
}

// Ends every other login: lost phones, shared computers. This device stays signed in.
function SignOutOthers({ disabled }: { disabled: boolean }) {
  const toast = useToast();
  const { replaceToken } = useAuth();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");

  async function signOut() {
    setError("");
    try {
      const { data } = await api.post<{ token: string }>("/auth/logout-others");
      replaceToken(data.token);
      toast.success("Signed out of every other device");
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <>
      <button
        type="button"
        disabled={disabled}
        onClick={() => setConfirming(true)}
        className="rounded-lg border border-slate-300 bg-surface px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
      >
        Sign out other devices
      </button>
      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
      <ConfirmDialog
        open={confirming}
        title="Sign out other devices?"
        message="Every other phone, tablet or browser signed in to your account will need to log in again. You'll stay signed in here."
        confirmLabel="Sign out others"
        busyLabel="Signing out..."
        tone="neutral"
        onConfirm={signOut}
        onClose={() => setConfirming(false)}
      />
    </>
  );
}

function PasswordForm({ disabled }: { disabled: boolean }) {
  const toast = useToast();
  const { replaceToken } = useAuth();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (next !== confirm) {
      setError("The new passwords don't match");
      return;
    }
    setError("");
    setSaving(true);
    try {
      const { data } = await api.put<{ token: string }>("/auth/password", { currentPassword: current, newPassword: next });
      replaceToken(data.token); // the old one no longer works
      toast.success("Password changed. You've been signed out everywhere else.");
      setCurrent("");
      setNext("");
      setConfirm("");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="max-w-md space-y-3">
      <label className="block text-sm text-slate-600">
        Current password
        <input
          type="password"
          autoComplete="current-password"
          required
          disabled={disabled}
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
          className={inputClass}
        />
      </label>
      <label className="block text-sm text-slate-600">
        New password
        <input
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          disabled={disabled}
          placeholder="At least 8 characters"
          value={next}
          onChange={(e) => setNext(e.target.value)}
          className={inputClass}
        />
      </label>
      <label className="block text-sm text-slate-600">
        Confirm new password
        <input
          type="password"
          autoComplete="new-password"
          required
          disabled={disabled}
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          className={inputClass}
        />
      </label>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <button type="submit" disabled={disabled || saving} className={primaryButton}>
        {saving ? "Saving..." : "Change password"}
      </button>
    </form>
  );
}

function DeleteAccount({ disabled }: { disabled: boolean }) {
  const { logout } = useAuth();
  const toast = useToast();
  const [password, setPassword] = useState("");
  const [typed, setTyped] = useState("");
  const [error, setError] = useState("");
  const [deleting, setDeleting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setDeleting(true);
    try {
      await api.delete("/auth/account", { data: { password } });
      toast.success("Your account and all its data were deleted");
      logout(); // the login page takes over
    } catch (err) {
      setError(errorMessage(err));
      setDeleting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="max-w-md space-y-3">
      <p className="flex items-start gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
        <AlertTriangle size={16} className="mt-0.5 shrink-0" />
        This permanently deletes your account, transactions, recurring rules, categories and budgets. It can't be
        undone, so export your data first if you want a copy.
      </p>
      <label className="block text-sm text-slate-600">
        Your password
        <input
          type="password"
          autoComplete="current-password"
          required
          disabled={disabled}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className={inputClass}
        />
      </label>
      <label className="block text-sm text-slate-600">
        Type <strong className="font-semibold text-slate-900">DELETE</strong> to confirm
        <input
          type="text"
          autoComplete="off"
          required
          disabled={disabled}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          className={inputClass}
        />
      </label>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <button
        type="submit"
        disabled={disabled || deleting || typed !== "DELETE" || !password}
        className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-500 disabled:opacity-40"
      >
        {deleting ? "Deleting..." : "Delete my account"}
      </button>
    </form>
  );
}

function NameForm({ disabled }: { disabled: boolean }) {
  const { user, updateUser } = useAuth();
  const toast = useToast();
  const [name, setName] = useState(user?.name ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const unchanged = name.trim() === (user?.name ?? "");

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const { data } = await api.patch("/auth/profile", { name: name.trim() });
      updateUser(data.user);
      setName(data.user.name);
      toast.success("Name saved");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="max-w-md space-y-3">
      <label className="block text-sm text-slate-600">
        Name
        <input
          type="text"
          autoComplete="name"
          required
          maxLength={50}
          disabled={disabled}
          value={name}
          onChange={(e) => setName(e.target.value)}
          className={inputClass}
        />
      </label>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <button type="submit" disabled={disabled || saving || unchanged || !name.trim()} className={primaryButton}>
        {saving ? "Saving..." : "Save name"}
      </button>
    </form>
  );
}

export default function Settings() {
  const { user } = useAuth();
  const toast = useToast();
  const currency = useSyncExternalStore(subscribeToCurrency, getCurrency);
  const [switching, setSwitching] = useState(false);
  // a currency was chosen but its rates couldn't be loaded, so amounts are still in naira
  const ratesFailed = getRatesStatus() === "failed" && getChosenCurrency() !== currency;
  const [exporting, setExporting] = useState(false);
  const isDemo = user?.email === DEMO_EMAIL;

  async function exportAll() {
    setExporting(true);
    try {
      const res = await api.get<Blob>("/transactions/export", { responseType: "blob" });
      const url = URL.createObjectURL(res.data);
      const link = document.createElement("a");
      link.href = url;
      link.download = "trackr-transactions-all.csv";
      link.click();
      URL.revokeObjectURL(url);
      toast.success("Export downloaded");
    } catch {
      toast.error("Could not export your transactions.");
    } finally {
      setExporting(false);
    }
  }

  // shown in each section the demo account can't use, saying what's locked there
  const demoNote = (locked: string) =>
    isDemo && (
      <p className="mb-3 max-w-md rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
        This is the shared demo account, so {locked}. Create your own account to try this.
      </p>
    );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Settings</h1>
        <p className="mt-1 text-sm text-slate-500">Signed in as {user?.email}</p>
      </div>

      <Section title="Your name" description="Shown in the greeting on your dashboard.">
        {isDemo && (
          <p className="mb-3 max-w-md rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
            The shared demo account's name can't be changed.
          </p>
        )}
        <NameForm disabled={isDemo} />
      </Section>

      <Section title="Appearance" description="Light, dark, or follow your device's setting.">
        <ThemePicker />
      </Section>

      <Section
        title="Currency"
        description="Amounts are stored in naira and converted at today's exchange rate. Amounts you type are in this currency. Saved on this device."
      >
        <Select
          ariaLabel="Currency"
          className="max-w-md"
          value={currency}
          onChange={async (code) => {
            setSwitching(true);
            const ok = await setCurrency(code);
            setSwitching(false);
            if (ok) toast.success(`Amounts now shown in ${code}`);
            else toast.error("Couldn't load exchange rates, so amounts stay in naira. Try again in a moment.");
          }}
          options={CURRENCIES.map((c) => ({ value: c.code, label: c.label }))}
        />
        {switching && <p className="mt-2 text-sm text-slate-500">Loading exchange rates...</p>}
        {ratesFailed && !switching && (
          <p className="mt-2 max-w-md rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
            Couldn't load exchange rates for {getChosenCurrency()}, so amounts are shown in naira for now.
          </p>
        )}
        <p className="mt-3 text-xs text-slate-500">
          <a href="https://www.exchangerate-api.com" target="_blank" rel="noreferrer" className="underline hover:text-slate-700">
            Rates by Exchange Rate API
          </a>
          , updated daily.
        </p>
      </Section>

      <Section title="Password" description="Use at least 8 characters.">
        {demoNote("its password can't be changed")}
        <PasswordForm disabled={isDemo} />
      </Section>

      <Section
        title="Devices"
        description="Lost a phone or used a shared computer? Sign out everywhere else. Changing your password does this too."
      >
        {demoNote("it can't sign out other devices: that would sign out everyone else exploring it")}
        <SignOutOthers disabled={isDemo} />
      </Section>

      <Section title="Your data" description="Download every transaction as a CSV file, ready for Excel or Google Sheets. Exported amounts are in naira.">
        <button
          type="button"
          onClick={exportAll}
          disabled={exporting}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-surface px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          <Download size={16} /> {exporting ? "Exporting..." : "Export all transactions"}
        </button>
      </Section>

      <Section title="Delete account" description="Remove your account and everything in it." danger>
        {demoNote("it can't be deleted")}
        <DeleteAccount disabled={isDemo} />
      </Section>
    </div>
  );
}

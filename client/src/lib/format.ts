import { DEFAULT_CURRENCY } from "../config";
import { api } from "./api";

// Currencies offered in Settings. Every amount is stored in naira; when another currency is chosen,
// amounts are converted with daily exchange rates for display, and typed amounts are converted
// back to naira before they're saved.
export const CURRENCIES = [
  { code: "NGN", label: "Nigerian naira (₦)" },
  { code: "USD", label: "US dollar ($)" },
  { code: "GBP", label: "British pound (£)" },
  { code: "EUR", label: "Euro (€)" },
  { code: "KES", label: "Kenyan shilling (KES)" },
  { code: "GHS", label: "Ghanaian cedi (GH₵)" },
  { code: "ZAR", label: "South African rand (R)" },
  { code: "CAD", label: "Canadian dollar (CA$)" },
] as const;

const BASE = "NGN";
const STORAGE_KEY = "currency";

type RatesStatus = "idle" | "loading" | "ready" | "failed";

function loadChoice(): string {
  const saved = localStorage.getItem(STORAGE_KEY);
  return CURRENCIES.some((c) => c.code === saved) ? saved! : DEFAULT_CURRENCY;
}

// whole amounts without decimals (₦5,000), anything else with exactly two ($72.10, not $72.1)
function makeFormatter(code: string) {
  const options = (digits: number) =>
    new Intl.NumberFormat("en", {
      style: "currency",
      currency: code,
      currencyDisplay: code === "CAD" ? "symbol" : "narrowSymbol", // "CA$", so it isn't mistaken for US dollars
      minimumFractionDigits: digits,
      maximumFractionDigits: 2,
    });
  const whole = options(0);
  const cents = options(2);
  return { format: (n: number) => (Math.round(n * 100) % 100 === 0 ? whole : cents).format(n) };
}

// what the user picked, and what is actually shown: naira until the rates have loaded
let chosen = loadChoice();
let currency = BASE;
let rate = 1; // units of `currency` per naira
let rates: Record<string, number> | null = null;
let status: RatesStatus = "idle";
let money = makeFormatter(currency);
const listeners = new Set<() => void>();

function apply(code: string) {
  const next = code === BASE || !rates?.[code] ? BASE : code;
  currency = next;
  rate = next === BASE ? 1 : rates![next];
  money = makeFormatter(next);
  listeners.forEach((l) => l());
}

let pending: Promise<boolean> | null = null;
function loadRates(): Promise<boolean> {
  if (rates) return Promise.resolve(true);
  if (pending) return pending;
  status = "loading";
  pending = api
    .get<{ rates: Record<string, number> }>("/rates")
    .then(({ data }) => {
      rates = data.rates;
      status = "ready";
      return true;
    })
    .catch(() => {
      status = "failed";
      return false;
    })
    .finally(() => {
      pending = null;
    });
  return pending;
}

// naira amount -> the chosen currency, formatted
export const formatMoney = (naira: number) => money.format(naira * rate);
// naira amount -> a plain number in the chosen currency (chart axes, prefilling forms)
export const toDisplay = (naira: number) => Math.round(naira * rate * 100) / 100;
// an amount typed in the chosen currency -> naira, to 2 decimal places
export const toNaira = (amount: number) => Math.round((amount / rate) * 100) / 100;
export const isConverted = () => currency !== BASE;

// --- amounts typed in any currency, whatever is on screen ---
export const BASE_CURRENCY = BASE;
const naira = makeFormatter(BASE);
export const formatNaira = (n: number) => naira.format(n);
// loads the daily rates if they aren't here yet; false if they couldn't be loaded
export const ensureRates = () => loadRates();
export const hasRate = (code: string) => code === BASE || !!rates?.[code];
// an amount typed in `code` -> naira, to 2 decimal places; null while that currency's rate isn't loaded
export function amountToNaira(amount: number, code: string): number | null {
  if (code === BASE) return Math.round(amount * 100) / 100;
  const r = rates?.[code];
  return r ? Math.round((amount / r) * 100) / 100 : null;
}

// For useSyncExternalStore: App re-renders the pages when the shown currency changes.
export const getCurrency = () => currency;
export const getChosenCurrency = () => chosen;
export const getRatesStatus = () => status;
export function subscribeToCurrency(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// Resolves to false when the rates couldn't be loaded; amounts then stay in naira.
export async function setCurrency(code: string): Promise<boolean> {
  chosen = code;
  localStorage.setItem(STORAGE_KEY, code);
  if (code === BASE) {
    apply(BASE);
    return true;
  }
  const ok = await loadRates();
  if (chosen === code) apply(ok ? code : BASE); // ignore an older choice that finished late
  return ok;
}

// a saved choice other than naira: fetch the rates as soon as the app starts
if (chosen !== BASE) void setCurrency(chosen);

// null when there's no previous value to compare against
export function percentChange(current: number, previous: number): number | null {
  if (previous === 0) return null;
  return ((current - previous) / previous) * 100;
}

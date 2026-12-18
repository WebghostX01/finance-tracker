import { DEFAULT_CURRENCY } from "../config";

// Currencies offered in Settings. Only how amounts are shown changes; nothing is converted.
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

const STORAGE_KEY = "currency";

function loadCurrency(): string {
  const saved = localStorage.getItem(STORAGE_KEY);
  return CURRENCIES.some((c) => c.code === saved) ? saved! : DEFAULT_CURRENCY;
}

function makeFormatter(code: string) {
  return new Intl.NumberFormat("en", {
    style: "currency",
    currency: code,
    currencyDisplay: code === "CAD" ? "symbol" : "narrowSymbol", // "CA$", so it isn't mistaken for US dollars
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
}

let currency = loadCurrency();
let money = makeFormatter(currency);
const listeners = new Set<() => void>();

export const formatMoney = (n: number) => money.format(n);

// For useSyncExternalStore: App re-renders the pages when the currency changes.
export const getCurrency = () => currency;
export function subscribeToCurrency(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setCurrency(code: string) {
  currency = code;
  money = makeFormatter(code);
  localStorage.setItem(STORAGE_KEY, code);
  listeners.forEach((l) => l());
}

// null when there's no previous value to compare against
export function percentChange(current: number, previous: number): number | null {
  if (previous === 0) return null;
  return ((current - previous) / previous) * 100;
}

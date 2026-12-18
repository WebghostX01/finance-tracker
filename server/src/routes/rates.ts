import { Router } from "express";

// Daily exchange rates from naira, for showing amounts in another currency.
// Source: https://www.exchangerate-api.com (open access, no key). Fetched at most every 12 hours
// and kept in memory; if a refresh fails, the last rates are served until it works again.
const SOURCE = "https://open.er-api.com/v6/latest/NGN";
const CURRENCIES = ["NGN", "USD", "GBP", "EUR", "KES", "GHS", "ZAR", "CAD"];
const MAX_AGE_MS = 12 * 60 * 60 * 1000;

type Rates = { base: "NGN"; rates: Record<string, number>; updatedAt: string };

let cache: { value: Rates; fetchedAt: number } | null = null;

async function fetchRates(): Promise<Rates> {
  const res = await fetch(SOURCE, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`Rates service answered ${res.status}`);
  const body = (await res.json()) as { result?: string; rates?: Record<string, number>; time_last_update_utc?: string };
  if (body.result !== "success" || !body.rates) throw new Error("Rates service sent no rates");

  const rates: Record<string, number> = {};
  for (const code of CURRENCIES) {
    const value = body.rates[code];
    if (typeof value !== "number" || !(value > 0)) throw new Error(`No rate for ${code}`);
    rates[code] = value;
  }
  const updated = body.time_last_update_utc ? new Date(body.time_last_update_utc) : new Date();
  return { base: "NGN", rates, updatedAt: (isNaN(updated.getTime()) ? new Date() : updated).toISOString() };
}

export async function getRates(): Promise<Rates | null> {
  if (cache && Date.now() - cache.fetchedAt < MAX_AGE_MS) return cache.value;
  try {
    cache = { value: await fetchRates(), fetchedAt: Date.now() };
  } catch (err) {
    console.error("Could not refresh exchange rates:", (err as Error).message);
    if (!cache) return null;
  }
  return cache.value;
}

// tests start each case with an empty cache
export function clearRatesCache() {
  cache = null;
}

const router = Router();

// public: rates aren't user data, and the login page shows amounts too
router.get("/", async (_req, res) => {
  const rates = await getRates();
  if (!rates) {
    res.status(503).json({ error: "Exchange rates are unavailable right now" });
    return;
  }
  res.set("Cache-Control", "public, max-age=3600").json(rates);
});

export default router;

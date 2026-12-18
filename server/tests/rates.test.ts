import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "./helpers.js";
import { clearRatesCache } from "../src/routes/rates.js";

const RATES = { NGN: 1, USD: 0.000721, GBP: 0.000577, EUR: 0.000685, KES: 0.0939, GHS: 0.00868, ZAR: 0.0129, CAD: 0.00104, JPY: 0.11 };

function serviceAnswers(body: object, status = 200) {
  return vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));
}

const good = { result: "success", time_last_update_utc: "Fri, 18 Dec 2026 00:02:31 +0000", rates: RATES };

beforeEach(() => {
  clearRatesCache();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("GET /rates", () => {
  it("returns naira rates for the supported currencies only, without signing in", async () => {
    vi.stubGlobal("fetch", serviceAnswers(good));

    const res = await request(app).get("/rates");

    expect(res.status).toBe(200);
    expect(res.body.base).toBe("NGN");
    expect(Object.keys(res.body.rates).sort()).toEqual(["CAD", "EUR", "GBP", "GHS", "KES", "NGN", "USD", "ZAR"]);
    expect(res.body.rates.USD).toBe(0.000721);
    expect(res.body.updatedAt).toBe("2026-12-18T00:02:31.000Z");
  });

  it("asks the rates service at most once every 12 hours", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const fetch = serviceAnswers(good);
    vi.stubGlobal("fetch", fetch);

    await request(app).get("/rates");
    await request(app).get("/rates");
    expect(fetch).toHaveBeenCalledTimes(1);

    vi.setSystemTime(Date.now() + 12 * 60 * 60 * 1000 + 1);
    await request(app).get("/rates");
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("keeps serving the last rates when a refresh fails", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.stubGlobal("fetch", serviceAnswers(good));
    await request(app).get("/rates");

    vi.setSystemTime(Date.now() + 13 * 60 * 60 * 1000);
    vi.stubGlobal("fetch", serviceAnswers({ error: "down" }, 500));
    const res = await request(app).get("/rates");

    expect(res.status).toBe(200);
    expect(res.body.rates.USD).toBe(0.000721);
  });

  it.each([
    ["the service errors", serviceAnswers({}, 500)],
    ["the service reports a failure", serviceAnswers({ result: "error" })],
    ["a currency is missing", serviceAnswers({ ...good, rates: { ...RATES, GHS: undefined } })],
    ["the network fails", vi.fn(async () => Promise.reject(new Error("offline")))],
  ])("answers 503 when %s and there are no earlier rates", async (_label, fetch) => {
    vi.stubGlobal("fetch", fetch);
    const res = await request(app).get("/rates");
    expect(res.status).toBe(503);
  });
});

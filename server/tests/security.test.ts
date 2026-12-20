import { Writable } from "node:stream";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp, parseOrigins } from "../src/app.js";
import { signUp } from "./helpers.js";

// Each test gets its own app, so rate-limit counts start from zero.
const limitedApp = () => createApp({ rateLimits: true });

const login = (app: ReturnType<typeof createApp>, password: string) =>
  request(app).post("/auth/login").send({ email: "ada@example.com", password });

describe("rate limits", () => {
  it("blocks the 11th failed login in 15 minutes with a clear message", async () => {
    await signUp("ada@example.com", "password123");
    const app = limitedApp();

    for (let i = 0; i < 10; i++) expect((await login(app, "wrong-password")).status).toBe(401);
    const blocked = await login(app, "wrong-password");

    expect(blocked.status).toBe(429);
    expect(blocked.body.error).toMatch(/^Too many attempts\. Try again in 1[45] minutes\.$/);
    expect(blocked.headers["ratelimit-policy"]).toBeDefined(); // tells clients the limit
  });

  it("blocks even the right password once the limit is reached", async () => {
    await signUp("ada@example.com", "password123");
    const app = limitedApp();
    for (let i = 0; i < 10; i++) await login(app, "wrong-password");

    expect((await login(app, "password123")).status).toBe(429);
  });

  it("doesn't count successful logins, so the shared demo account never gets blocked", async () => {
    await signUp("ada@example.com", "password123");
    const app = limitedApp();

    for (let i = 0; i < 15; i++) expect((await login(app, "password123")).status).toBe(200);
  });

  it("limits sign-ups to 10 an hour", async () => {
    const app = limitedApp();
    for (let i = 0; i < 10; i++) {
      const res = await request(app).post("/auth/register").send({ email: `user${i}@example.com`, password: "password123" });
      expect(res.status).toBe(201);
    }
    const blocked = await request(app).post("/auth/register").send({ email: "one-more@example.com", password: "password123" });
    expect(blocked.status).toBe(429);
  });

  it("limits password changes to 5 in 15 minutes", async () => {
    const { token } = await signUp("ada@example.com", "password123");
    const app = limitedApp();
    const attempt = () =>
      request(app)
        .put("/auth/password")
        .set("Authorization", `Bearer ${token}`)
        .send({ currentPassword: "wrong-password", newPassword: "betterpass456" });

    for (let i = 0; i < 5; i++) expect((await attempt()).status).toBe(400);
    expect((await attempt()).status).toBe(429);
  });

  it("can be turned off (the end-to-end test server does)", async () => {
    await signUp("ada@example.com", "password123");
    const app = createApp({ rateLimits: false });
    for (let i = 0; i < 12; i++) expect((await login(app, "wrong-password")).status).toBe(401);
  });
});

describe("security headers", () => {
  it("adds helmet's headers and hides that the server is Express", async () => {
    const res = await request(createApp()).get("/health");

    expect(res.headers["x-powered-by"]).toBeUndefined();
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["strict-transport-security"]).toBeDefined();
    expect(res.headers["x-frame-options"]).toBe("SAMEORIGIN");
    expect(res.headers["cross-origin-resource-policy"]).toBe("cross-origin"); // the web app is on another domain
  });

  it("still allows the web app's origin (CORS)", async () => {
    process.env.CLIENT_URL = "https://trackr.example";
    try {
      const res = await request(createApp()).get("/health").set("Origin", "https://trackr.example");
      expect(res.headers["access-control-allow-origin"]).toBe("https://trackr.example");
    } finally {
      delete process.env.CLIENT_URL;
    }
  });

  it("reads CLIENT_URL even with stray quotes, spaces or trailing slashes", async () => {
    expect(parseOrigins(`"https://a.example/, https://b.example ,'https://c.example//'"`)).toEqual([
      "https://a.example",
      "https://b.example",
      "https://c.example",
    ]);
    expect(parseOrigins(undefined)).toEqual(["http://localhost:5173"]);
    expect(parseOrigins(' , "" ')).toEqual(["http://localhost:5173"]);

    process.env.CLIENT_URL = '"https://trackr.example/, https://other.example"';
    try {
      for (const origin of ["https://trackr.example", "https://other.example"]) {
        const res = await request(createApp()).get("/health").set("Origin", origin);
        expect(res.headers["access-control-allow-origin"]).toBe(origin);
      }
      const stranger = await request(createApp()).get("/health").set("Origin", "https://evil.example");
      expect(stranger.headers["access-control-allow-origin"]).toBeUndefined();
    } finally {
      delete process.env.CLIENT_URL;
    }
  });
});

describe("request logging", () => {
  function captureLogs() {
    const lines: Record<string, unknown>[] = [];
    const stream = new Writable({
      write(chunk, _encoding, done) {
        for (const line of String(chunk).split("\n").filter(Boolean)) lines.push(JSON.parse(line));
        done();
      },
    });
    return { lines, app: createApp({ rateLimits: false, logStream: stream }) };
  }

  it("logs method, path, status and the signed-in user, without bodies or headers", async () => {
    const { token, userId } = await signUp("ada@example.com", "password123");
    const { lines, app } = captureLogs();

    await request(app).get("/categories").set("Authorization", `Bearer ${token}`);
    await request(app).post("/auth/login").send({ email: "ada@example.com", password: "password123" });

    const [categories, loginLine] = lines;
    expect(categories).toMatchObject({ req: { method: "GET", url: "/categories" }, res: { status: 200 }, userId });
    expect(categories?.responseTime).toEqual(expect.any(Number));
    expect(loginLine).toMatchObject({ req: { method: "POST", url: "/auth/login" }, res: { status: 200 } });
    const everything = JSON.stringify(lines);
    expect(everything).not.toContain("password123");
    expect(everything).not.toContain(token);
  });

  it("skips /health, so uptime pings don't flood the logs", async () => {
    const { lines, app } = captureLogs();
    await request(app).get("/health");
    expect(lines).toHaveLength(0);
  });
});

import { rateLimit, type Options } from "express-rate-limit";
import type { Request, Response } from "express";

// Limits per visitor (by IP address). Counts live in this server's memory: they reset on a restart
// and aren't shared between servers, which is fine for one instance (several would need a shared
// store such as Redis).

export type RateLimits = { enabled: boolean };

// "Too many attempts. Try again in 12 minutes."
function tooMany(req: Request, res: Response, _next: unknown, options: Options) {
  const resetTime = (req as Request & { rateLimit?: { resetTime?: Date } }).rateLimit?.resetTime;
  const minutes = Math.max(1, Math.ceil(((resetTime?.getTime() ?? Date.now() + options.windowMs) - Date.now()) / 60_000));
  res.status(429).json({ error: `Too many attempts. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.` });
}

const MINUTE = 60_000;

const common = {
  standardHeaders: "draft-8" as const, // tells clients their limit and when it resets
  legacyHeaders: false,
  handler: tooMany,
};

export function createRateLimiters({ enabled }: RateLimits) {
  const skip = () => !enabled;
  return {
    // password guessing: only failed logins count, so the shared demo account never gets blocked
    login: rateLimit({ ...common, skip, windowMs: 15 * MINUTE, limit: 10, skipSuccessfulRequests: true }),
    register: rateLimit({ ...common, skip, windowMs: 60 * MINUTE, limit: 10 }),
    // these check the current password too, so they could also be used for guessing
    sensitive: rateLimit({ ...common, skip, windowMs: 15 * MINUTE, limit: 5 }),
    // a safety net against floods; normal use is far below it
    general: rateLimit({ ...common, skip, windowMs: 10 * MINUTE, limit: 600 }),
  };
}

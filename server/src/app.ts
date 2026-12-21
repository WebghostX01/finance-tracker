import express from "express";
import cors from "cors";
import helmet from "helmet";
import { pinoHttp } from "pino-http";
import type { DestinationStream } from "pino";
import authRouter from "./routes/auth.js";
import categoriesRouter from "./routes/categories.js";
import transactionsRouter from "./routes/transactions.js";
import summaryRouter from "./routes/summary.js";
import budgetsRouter from "./routes/budgets.js";
import importExportRouter from "./routes/importExport.js";
import recurringRouter from "./routes/recurring.js";
import goalsRouter from "./routes/goals.js";
import insightsRouter from "./routes/insights.js";
import ratesRouter from "./routes/rates.js";
import { requireAuth } from "./middleware/auth.js";
import { catchUpRecurring } from "./lib/recurring.js";
import { createRateLimiters } from "./lib/rateLimits.js";
import type { AuthRequest } from "./middleware/auth.js";

type AppOptions = {
  // on unless RATE_LIMITS=off (the end-to-end test server sets that; the API tests pass false)
  rateLimits?: boolean;
  // where request logs go: stdout (Render's log view) by default, none in tests
  logStream?: DestinationStream | false;
};

// The Express app without app.listen(), so tests can import it directly.
// CLIENT_URL lists the websites allowed to call the API, separated by commas. A browser's origin
// never has quotes, spaces or a trailing slash, so strip any that crept in when the value was
// pasted into the host's settings: one stray character would otherwise lock every visitor out.
export function parseOrigins(value: string | undefined): string[] {
  const origins = (value ?? "")
    .split(",")
    .map((o) => o.trim().replace(/^["']+|["']+$/g, "").trim().replace(/\/+$/, ""))
    .filter(Boolean);
  return origins.length > 0 ? origins : ["http://localhost:5173"];
}

export function createApp({
  rateLimits = process.env.RATE_LIMITS !== "off",
  logStream = process.env.NODE_ENV === "test" ? false : undefined,
}: AppOptions = {}) {
  const allowedOrigins = parseOrigins(process.env.CLIENT_URL);
  const limiters = createRateLimiters({ enabled: rateLimits });

  const app = express();
  // Render's proxy sits in front of the API: trust its X-Forwarded-For, so each visitor has their
  // own IP address (and rate limit) instead of everyone sharing the proxy's
  app.set("trust proxy", 1);

  // standard protective headers, and no "X-Powered-By: Express"; the API is meant to be called
  // from the web app's own domain, so its responses may be read cross-origin
  app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));

  // one line per request: method, path, status, time and user; never bodies or headers, so
  // passwords and statements stay out of the logs. Uptime pings to /health are skipped.
  if (logStream !== false) {
    app.use(
      pinoHttp(
        {
          autoLogging: { ignore: (req) => req.url === "/health" },
          serializers: {
            req: (req) => ({ method: req.method, url: req.url }),
            res: (res) => ({ status: res.statusCode }),
          },
          customProps: (req) => ({ userId: (req as unknown as AuthRequest).userId }),
        },
        logStream
      )
    );
  }

  app.use(cors({ origin: allowedOrigins }));
  app.use(limiters.general);
  // imports send up to 1,000 rows at once; everything else keeps the default 100 KB limit
  app.use("/transactions/import", express.json({ limit: "2mb" }));
  app.use(express.json());

  app.get("/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  // public, with stricter limits where passwords are checked
  app.post("/auth/login", limiters.login);
  app.post("/auth/register", limiters.register);
  app.put("/auth/password", limiters.sensitive);
  app.delete("/auth/account", limiters.sensitive);
  app.use("/auth", authRouter);
  app.use("/rates", ratesRouter);

  // before anything that reads transactions: create recurring occurrences that have come due
  app.use(["/transactions", "/summary", "/budgets"], requireAuth, catchUpRecurring);

  // each of these routers applies requireAuth itself
  app.use("/categories", categoriesRouter);
  app.use("/transactions", importExportRouter); // /transactions/export and /transactions/import
  app.use("/transactions", transactionsRouter);
  app.use("/summary", summaryRouter);
  app.use("/budgets", budgetsRouter);
  app.use("/recurring", recurringRouter);
  app.use("/goals", goalsRouter);
  app.use("/insights", insightsRouter);

  return app;
}

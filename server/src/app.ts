import express from "express";
import cors from "cors";
import authRouter from "./routes/auth.js";
import categoriesRouter from "./routes/categories.js";
import transactionsRouter from "./routes/transactions.js";
import summaryRouter from "./routes/summary.js";
import budgetsRouter from "./routes/budgets.js";
import importExportRouter from "./routes/importExport.js";
import recurringRouter from "./routes/recurring.js";
import ratesRouter from "./routes/rates.js";
import { requireAuth } from "./middleware/auth.js";
import { catchUpRecurring } from "./lib/recurring.js";

// The Express app without app.listen(), so tests can import it directly.
export function createApp() {
  const allowedOrigins = process.env.CLIENT_URL?.split(",") ?? ["http://localhost:5173"];

  const app = express();
  app.use(cors({ origin: allowedOrigins }));
  // imports send up to 1,000 rows at once; everything else keeps the default 100 KB limit
  app.use("/transactions/import", express.json({ limit: "2mb" }));
  app.use(express.json());

  app.get("/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  // public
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

  return app;
}

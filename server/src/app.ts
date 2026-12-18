import express from "express";
import cors from "cors";
import authRouter from "./routes/auth.js";
import categoriesRouter from "./routes/categories.js";
import transactionsRouter from "./routes/transactions.js";
import summaryRouter from "./routes/summary.js";
import budgetsRouter from "./routes/budgets.js";

// The Express app without app.listen(), so tests can import it directly.
export function createApp() {
  const allowedOrigins = process.env.CLIENT_URL?.split(",") ?? ["http://localhost:5173"];

  const app = express();
  app.use(cors({ origin: allowedOrigins }));
  app.use(express.json());

  app.get("/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  // public
  app.use("/auth", authRouter);

  // each of these routers applies requireAuth itself
  app.use("/categories", categoriesRouter);
  app.use("/transactions", transactionsRouter);
  app.use("/summary", summaryRouter);
  app.use("/budgets", budgetsRouter);

  return app;
}

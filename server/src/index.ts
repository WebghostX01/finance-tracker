import "dotenv/config";
import express from "express";
import cors from "cors";
import authRouter from "../src/routes/auth.js";
import { requireAuth, type AuthRequest } from "../src/middleware/auth.js";

//
import categoriesRouter from "../src/routes/categories.js";
import transactionsRouter from "../src/routes/transactions.js";
import summaryRouter from "../src/routes/summary.js";

if (!process.env.JWT_SECRET) {
  throw new Error("JWT_SECRET is not set");
}

const app = express();
app.use(cors());
app.use(express.json());

app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.use("/auth", authRouter);

// Use the requireAuth middleware for all routes 
app.use("/categories", categoriesRouter);
app.use("/transactions", transactionsRouter);
app.use("/summary", summaryRouter);

// temporary route to test the middleware
app.get("/me", requireAuth, (req, res) => {
  res.json({ userId: (req as AuthRequest).userId });
});

app.listen(4000, () => console.log("Server running on http://localhost:4000"));
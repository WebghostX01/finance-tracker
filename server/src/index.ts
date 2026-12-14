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

const allowedOrigins = process.env.CLIENT_URL?.split(",") ?? ["http://localhost:5173"];

const app = express();
app.use(cors({ origin: allowedOrigins }));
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

const PORT = Number(process.env.PORT) || 4000;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
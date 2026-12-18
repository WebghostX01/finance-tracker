import "dotenv/config";
import express from "express";
import cors from "cors";
import authRouter from "./routes/auth.js";
import categoriesRouter from "./routes/categories.js";
import transactionsRouter from "./routes/transactions.js";
import summaryRouter from "./routes/summary.js";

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

// public
app.use("/auth", authRouter);

// each of these routers applies requireAuth itself
app.use("/categories", categoriesRouter);
app.use("/transactions", transactionsRouter);
app.use("/summary", summaryRouter);

const PORT = Number(process.env.PORT) || 4000;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));

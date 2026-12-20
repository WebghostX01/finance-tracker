import request from "supertest";
import { createApp } from "../src/app.js";

// rate limits off: the tests sign up hundreds of users from one address (tests/security.test.ts covers them)
export const app = createApp({ rateLimits: false });

export async function signUp(email = "ada@example.com", password = "password123") {
  const res = await request(app).post("/auth/register").send({ email, password });
  if (res.status !== 201) throw new Error(`sign up failed: ${res.status} ${JSON.stringify(res.body)}`);
  return { token: res.body.token as string, userId: res.body.user.id as number };
}

// supertest requests with the user's token already attached
export function as(token: string) {
  const auth = { Authorization: `Bearer ${token}` };
  return {
    get: (url: string) => request(app).get(url).set(auth),
    post: (url: string, body: object) => request(app).post(url).set(auth).send(body),
    put: (url: string, body: object) => request(app).put(url).set(auth).send(body),
    delete: (url: string) => request(app).delete(url).set(auth),
  };
}

export async function createCategory(token: string, name = "Food") {
  const res = await as(token).post("/categories", { name });
  if (res.status !== 201) throw new Error(`create category failed: ${res.status}`);
  return res.body as { id: number; name: string };
}

type NewTransaction = {
  categoryId: number;
  amount?: number;
  type?: "INCOME" | "EXPENSE";
  date?: string;
  note?: string;
};

export async function createTransaction(token: string, t: NewTransaction) {
  const res = await as(token).post("/transactions", {
    amount: 1000,
    type: "EXPENSE",
    date: "2026-03-15",
    ...t,
  });
  if (res.status !== 201) throw new Error(`create transaction failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body as { id: number; amount: string; type: string; categoryId: number; note: string | null };
}

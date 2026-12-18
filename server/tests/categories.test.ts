import { describe, expect, it } from "vitest";
import { as, createCategory, signUp } from "./helpers.js";

describe("categories", () => {
  it("creates a category and lists them alphabetically", async () => {
    const { token } = await signUp();
    await createCategory(token, "Transport");
    await createCategory(token, "Food");

    const res = await as(token).get("/categories");

    expect(res.status).toBe(200);
    expect(res.body.map((c: { name: string }) => c.name)).toEqual(["Food", "Transport"]);
  });

  it("rejects a duplicate name", async () => {
    const { token } = await signUp();
    await createCategory(token, "Food");

    const res = await as(token).post("/categories", { name: "Food" });
    expect(res.status).toBe(409);
  });

  it("rejects an empty name", async () => {
    const { token } = await signUp();
    const res = await as(token).post("/categories", { name: "   " });
    expect(res.status).toBe(400);
  });

  it("lets two users have a category with the same name", async () => {
    const ada = await signUp("ada@example.com");
    const bob = await signUp("bob@example.com");
    await createCategory(ada.token, "Food");

    const res = await as(bob.token).post("/categories", { name: "Food" });
    expect(res.status).toBe(201);
  });
});

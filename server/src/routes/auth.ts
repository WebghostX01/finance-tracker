import { Router } from "express";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { DEMO_EMAIL } from "../lib/demo.js";
import { ensureFreshDemo } from "../lib/demoData.js";
import { requireAuth, type AuthRequest } from "../middleware/auth.js";

const router = Router();

const credentials = z.object({
  email: z.string().email().toLowerCase(),
  password: z.string().min(8),
});

const name = z.string().trim().min(1).max(50);

// the sign-up form always sends a name; the API also accepts none, like accounts made before names
const registration = credentials.extend({ name: name.optional() });

// what the web app keeps about the signed-in user
function publicUser(user: { id: number; email: string; name: string | null }) {
  return { id: user.id, email: user.email, name: user.name };
}

// v: the user's session version when the token was issued (middleware/auth.ts checks it)
function signToken(user: { id: number; tokenVersion: number }) {
  return jwt.sign({ userId: user.id, v: user.tokenVersion }, process.env.JWT_SECRET!, { expiresIn: "7d" });
}

// ends every login the user has, then returns a fresh token for the device that asked
async function endOtherSessions(userId: number, data: { passwordHash?: string } = {}) {
  const user = await prisma.user.update({ where: { id: userId }, data: { ...data, tokenVersion: { increment: 1 } } });
  return signToken(user);
}

router.post("/register", async (req, res) => {
  const parsed = registration.safeParse(req.body);
  if (!parsed.success) {
    const nameProblem = parsed.error.issues.some((i) => i.path[0] === "name");
    res.status(400).json({
      error: nameProblem
        ? "Enter your name (up to 50 characters)"
        : "Valid email and a password of 8+ characters required",
    });
    return;
  }
  const { email, password, name } = parsed.data;

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    res.status(409).json({ error: "Email already registered" });
    return;
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const user = await prisma.user.create({ data: { email, name: name ?? null, passwordHash } });

  res.status(201).json({ token: signToken(user), user: publicUser(user) });
});

router.post("/login", async (req, res) => {
  const parsed = credentials.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid input" });
    return;
  }
  const { email, password } = parsed.data;

  // the shared demo account starts fresh each day: the day's first demo login rebuilds it
  if (email === DEMO_EMAIL) {
    try {
      if (await ensureFreshDemo()) req.log?.info("Demo account reset for the day");
    } catch (err) {
      req.log?.error({ err }, "Demo reset failed"); // log in with the existing demo data instead
    }
  }

  const user = await prisma.user.findUnique({ where: { email } });
  const valid = user && (await bcrypt.compare(password, user.passwordHash));
  if (!user || !valid) {
    res.status(401).json({ error: "Incorrect email or password" });
    return;
  }

  res.json({ token: signToken(user), user: publicUser(user) });
});

// The signed-in user, after checking their password. Answers with 400 rather than 401 for a wrong
// password: the web app treats any 401 as an expired login and signs the user out.
async function checkPassword(userId: number, password: string) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) return { error: 404, message: "Account not found" } as const;
  if (user.email === DEMO_EMAIL) return { error: 403, message: "The demo account can't be changed" } as const;
  if (!(await bcrypt.compare(password, user.passwordHash)))
    return { error: 400, message: "Your current password is incorrect" } as const;
  return { user } as const;
}

const passwordChange = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8),
});

// UPDATE PROFILE (the name shown on the dashboard)
router.patch("/profile", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId!;
  const parsed = z.object({ name }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Enter your name (up to 50 characters)" });
    return;
  }
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) {
    res.status(404).json({ error: "Account not found" });
    return;
  }
  if (user.email === DEMO_EMAIL) {
    res.status(403).json({ error: "The demo account can't be changed" });
    return;
  }
  const updated = await prisma.user.update({ where: { id: userId }, data: { name: parsed.data.name } });
  res.json({ user: publicUser(updated) });
});

// CHANGE PASSWORD
router.put("/password", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId!;
  const parsed = passwordChange.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Your new password needs at least 8 characters" });
    return;
  }
  const { currentPassword, newPassword } = parsed.data;
  if (currentPassword === newPassword) {
    res.status(400).json({ error: "Choose a password different from your current one" });
    return;
  }

  const checked = await checkPassword(userId, currentPassword);
  if ("error" in checked) {
    res.status(checked.error).json({ error: checked.message });
    return;
  }

  // a new password signs out every other device; this one gets a fresh token
  const token = await endOtherSessions(userId, { passwordHash: await bcrypt.hash(newPassword, 10) });
  res.json({ token });
});

// SIGN OUT OTHER DEVICES: every other login ends; this device gets a fresh token
router.post("/logout-others", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId!;
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
  if (user?.email === DEMO_EMAIL) {
    // one visitor would sign out everyone else using the shared demo
    res.status(403).json({ error: "The demo account can't be changed" });
    return;
  }
  res.json({ token: await endOtherSessions(userId) });
});

// DELETE ACCOUNT, with everything in it
router.delete("/account", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId!;
  const parsed = z.object({ password: z.string().min(1) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Enter your password to confirm" });
    return;
  }

  const checked = await checkPassword(userId, parsed.data.password);
  if ("error" in checked) {
    res.status(checked.error).json({ error: checked.message });
    return;
  }

  // children first (transactions point at categories and rules), all or nothing
  await prisma.$transaction([
    prisma.transaction.deleteMany({ where: { userId } }),
    prisma.recurringTransaction.deleteMany({ where: { userId } }),
    prisma.category.deleteMany({ where: { userId } }),
    prisma.user.delete({ where: { id: userId } }),
  ]);
  res.status(204).send();
});

export default router;
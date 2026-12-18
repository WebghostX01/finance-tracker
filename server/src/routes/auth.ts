import { Router } from "express";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { DEMO_EMAIL } from "../lib/demo.js";
import { requireAuth, type AuthRequest } from "../middleware/auth.js";

const router = Router();

const credentials = z.object({
  email: z.string().email().toLowerCase(),
  password: z.string().min(8),
});

function signToken(userId: number) {
  return jwt.sign({ userId }, process.env.JWT_SECRET!, { expiresIn: "7d" });
}

router.post("/register", async (req, res) => {
  const parsed = credentials.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Valid email and a password of 8+ characters required" });
    return;
  }
  const { email, password } = parsed.data;

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    res.status(409).json({ error: "Email already registered" });
    return;
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const user = await prisma.user.create({ data: { email, passwordHash } });

  res.status(201).json({ token: signToken(user.id), user: { id: user.id, email: user.email } });
});

router.post("/login", async (req, res) => {
  const parsed = credentials.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid input" });
    return;
  }
  const { email, password } = parsed.data;

  const user = await prisma.user.findUnique({ where: { email } });
  const valid = user && (await bcrypt.compare(password, user.passwordHash));
  if (!user || !valid) {
    res.status(401).json({ error: "Incorrect email or password" });
    return;
  }

  res.json({ token: signToken(user.id), user: { id: user.id, email: user.email } });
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

  await prisma.user.update({
    where: { id: userId },
    data: { passwordHash: await bcrypt.hash(newPassword, 10) },
  });
  res.status(204).send();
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
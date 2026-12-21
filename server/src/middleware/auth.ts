import type { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { prisma } from "../lib/prisma.js";

export interface AuthRequest extends Request {
  userId?: number;
}

// what a login token carries; logins issued before session versions existed have no v, which counts as 0
type TokenPayload = { userId: number; v?: number };

export const SESSION_ENDED = "Your session has ended. Log in again";

// A valid signature isn't enough: the account must still exist, and the token must carry the user's
// current session version. Raising the version (signing out other devices, changing the password)
// ends every token issued before it, at the cost of one primary-key lookup per request.
export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    res.status(401).json({ error: "Missing token" });
    return;
  }
  let payload: TokenPayload;
  try {
    payload = jwt.verify(header.slice(7), process.env.JWT_SECRET!) as TokenPayload;
  } catch {
    res.status(401).json({ error: "Invalid or expired token" });
    return;
  }

  const user = await prisma.user.findUnique({ where: { id: payload.userId }, select: { tokenVersion: true } });
  if (!user || (payload.v ?? 0) !== user.tokenVersion) {
    res.status(401).json({ error: SESSION_ENDED });
    return;
  }
  (req as AuthRequest).userId = payload.userId;
  next();
}

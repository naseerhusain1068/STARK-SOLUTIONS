import type { Request, Response, NextFunction } from 'express';
import { and, eq, gt } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { users, userSessions } from '../db/schema.ts';
import { hashSessionToken, sanitizeUser } from '../lib/session-crypto.ts';

export type SafeUserRecord = Omit<typeof users.$inferSelect, 'passwordHash'>;

export interface AuthRequest extends Request {
  dbUser?: SafeUserRecord;
  sessionTokenHash?: string;
}

export const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

export async function createDatabaseSession(userId: number, rawToken: string): Promise<Date> {
  const tokenHash = hashSessionToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  await db.insert(userSessions).values({
    tokenHash,
    userId,
    expiresAt,
  });
  return expiresAt;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !/^bearer\s+/i.test(authHeader)) {
    res.status(401).json({ error: 'Please sign in or open the workspace to continue.' });
    return;
  }

  const token = authHeader.replace(/^bearer\s+/i, '').trim();
  if (!token) {
    res.status(401).json({ error: 'Session token is missing.' });
    return;
  }

  const tokenHash = hashSessionToken(token);
  try {
    const rows = await db
      .select({
        user: users,
        session: userSessions,
      })
      .from(userSessions)
      .innerJoin(users, eq(userSessions.userId, users.id))
      .where(and(eq(userSessions.tokenHash, tokenHash), gt(userSessions.expiresAt, new Date())))
      .limit(1);

    if (rows.length === 0) {
      res.status(401).json({ error: 'Your session expired. Please sign in again.' });
      return;
    }

    req.sessionTokenHash = tokenHash;
    req.dbUser = sanitizeUser(rows[0].user);
    next();
  } catch (error) {
    console.error('Database session verification failed:', error);
    res.status(503).json({ error: 'Account service is temporarily initializing. Please retry.' });
  }
};

export const requireRole = (...allowedRoles: string[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.dbUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!allowedRoles.includes(req.dbUser.role)) {
      res.status(403).json({ error: 'You do not have permission to access this resource.' });
      return;
    }
    next();
  };
};

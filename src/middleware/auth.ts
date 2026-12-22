import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';

export type UserRecord = typeof users.$inferSelect;

export interface AuthRequest extends Request {
  firebaseUser?: DecodedIdToken;
  dbUser?: UserRecord;
}

const INITIAL_ADMIN_EMAIL = process.env['ADMIN_EMAIL']?.toLowerCase() ?? 'naseerhusain1068@gmail.com';

async function syncUserFromToken(decoded: DecodedIdToken): Promise<UserRecord> {
  const email = (decoded.email ?? '').toLowerCase();
  const displayName = decoded.name ?? (email ? email.split('@')[0] : 'Scholar');
  const avatarUrl = decoded.picture ?? '';
  const defaultRole = email && email === INITIAL_ADMIN_EMAIL ? 'admin' : 'student';

  try {
    const existing = await db.select().from(users).where(eq(users.uid, decoded.uid)).limit(1);
    if (existing.length > 0) {
      const current = existing[0];
      const updated = await db
        .update(users)
        .set({
          email: email || current.email,
          avatarUrl: avatarUrl || current.avatarUrl,
          updatedAt: new Date(),
        })
        .where(eq(users.uid, decoded.uid))
        .returning();
      return updated[0];
    }

    const inserted = await db
      .insert(users)
      .values({
        uid: decoded.uid,
        email: email || `${decoded.uid}@studyai.local`,
        displayName,
        avatarUrl,
        role: defaultRole,
        learningLevel: 'Intermediate',
        dailyGoalMinutes: 60,
        streakDays: 1,
        totalHours: 0,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: email || `${decoded.uid}@studyai.local`,
          updatedAt: new Date(),
        },
      })
      .returning();
    return inserted[0];
  } catch (error) {
    console.error('Database user sync failed:', error);
    throw new Error('Failed to load user profile.', { cause: error });
  }
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Authentication token is empty.' });
    return;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.firebaseUser = decoded;
    req.dbUser = await syncUserFromToken(decoded);
    next();
  } catch (error) {
    console.error('Auth verification error:', error);
    res.status(401).json({ error: 'Invalid or expired authentication session.' });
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

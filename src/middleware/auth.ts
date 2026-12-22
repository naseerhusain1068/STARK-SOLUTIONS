import type { Request, Response, NextFunction } from 'express';
import { decodeJwt } from 'jose';
import { verifyFirebaseToken, type VerifiedIdentity } from '../lib/firebase-admin.ts';
import { getSupabaseServerConfig, verifySupabaseJwt } from '../lib/supabase-server.ts';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';

export type UserRecord = typeof users.$inferSelect;

export interface AuthRequest extends Request {
  identity?: VerifiedIdentity;
  dbUser?: UserRecord;
}

const INITIAL_ADMIN_EMAIL = (process.env['ADMIN_EMAIL'] ?? 'naseerhusain1068@gmail.com')
  .trim()
  .toLowerCase();

async function verifyBearerToken(token: string): Promise<VerifiedIdentity> {
  // Inspect unverified issuer claim solely to route to the matching cryptographic verifier
  let issuer = '';
  try {
    const peek = decodeJwt(token);
    issuer = typeof peek.iss === 'string' ? peek.iss : '';
  } catch {
    throw new Error('Malformed authentication token.');
  }

  const supabaseCfg = getSupabaseServerConfig();
  const supabaseIssuer = supabaseCfg.url ? `${supabaseCfg.url.replace(/\/$/, '')}/auth/v1` : '';

  if (supabaseIssuer && issuer === supabaseIssuer) {
    const payload = await verifySupabaseJwt(token);
    const uid = typeof payload.sub === 'string' ? payload.sub : '';
    if (!uid) {
      throw new Error('Supabase token missing subject claim.');
    }
    const email = typeof payload['email'] === 'string' ? payload['email'].toLowerCase() : '';
    const userMeta =
      typeof payload['user_metadata'] === 'object' && payload['user_metadata'] !== null
        ? (payload['user_metadata'] as Record<string, unknown>)
        : {};
    const name =
      typeof userMeta['full_name'] === 'string'
        ? userMeta['full_name'].trim()
        : typeof userMeta['name'] === 'string'
          ? userMeta['name'].trim()
          : '';
    const picture = typeof userMeta['avatar_url'] === 'string' ? userMeta['avatar_url'] : '';
    return {
      uid: `sb:${uid}`,
      email,
      name,
      picture,
      provider: 'supabase',
    };
  }

  return verifyFirebaseToken(token);
}

async function syncUserFromIdentity(identity: VerifiedIdentity): Promise<UserRecord> {
  const safeEmail = identity.email || `${identity.uid}@studyai.local`;
  const fallbackName = identity.name || safeEmail.split('@')[0] || 'Scholar';
  const defaultRole = identity.email && identity.email === INITIAL_ADMIN_EMAIL ? 'admin' : 'student';

  try {
    // Single atomic upsert avoids race conditions on simultaneous initial requests
    const result = await db
      .insert(users)
      .values({
        uid: identity.uid,
        email: safeEmail,
        displayName: fallbackName,
        avatarUrl: identity.picture,
        role: defaultRole,
        learningLevel: 'Intermediate',
        dailyGoalMinutes: 60,
        streakDays: 1,
        totalHours: 0,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: safeEmail,
          ...(identity.picture ? { avatarUrl: identity.picture } : {}),
          updatedAt: new Date(),
        },
      })
      .returning();

    if (!result[0]) {
      throw new Error('User upsert returned no row.');
    }
    return result[0];
  } catch (error) {
    console.error('Database user sync failed:', error);
    throw new Error('Account database sync failed. Please try again in a moment.', { cause: error });
  }
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !/^bearer\s+/i.test(authHeader)) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const token = authHeader.replace(/^bearer\s+/i, '').trim();
  if (!token) {
    res.status(401).json({ error: 'Authentication token is empty.' });
    return;
  }

  // Layer 1: Cryptographic token verification (returns 401 on invalid/expired tokens)
  let identity: VerifiedIdentity;
  try {
    identity = await verifyBearerToken(token);
  } catch (error) {
    console.error('Token verification failed:', error);
    res.status(401).json({ error: 'Your sign-in session expired or could not be verified. Please sign in again.' });
    return;
  }

  // Layer 2: Database profile sync (returns 503 if DB is waking up, never disguised as 401)
  try {
    req.identity = identity;
    req.dbUser = await syncUserFromIdentity(identity);
    next();
  } catch (error) {
    console.error('Account sync error after verified login:', error);
    res.status(503).json({ error: 'Your account is temporarily initializing. Please retry in a moment.' });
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

import crypto from 'crypto';
import { promisify } from 'util';

const scryptAsync = promisify(crypto.scrypt);
const KEY_LENGTH = 64;

export const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

export interface SessionPayload {
  jti: string;
  id: number;
  uid: string;
  email: string;
  displayName: string;
  role: 'student' | 'teacher' | 'admin';
  learningLevel: string;
  dailyGoalMinutes: number;
  streakDays: number;
  totalHours: number;
  bio: string;
  avatarUrl: string;
  authProvider: string;
  exp: number;
}

declare global {
  var _starkAuthSecret: Buffer | undefined;
  var _starkRevokedTokens: Map<string, number> | undefined;
}

function getSigningSecret(): Buffer {
  const envSecret = process.env['AUTH_SECRET'];
  if (envSecret && envSecret.trim().length >= 16) {
    return crypto.createHash('sha256').update(envSecret.trim()).digest();
  }
  if (!globalThis._starkAuthSecret) {
    globalThis._starkAuthSecret = crypto.randomBytes(32);
  }
  return globalThis._starkAuthSecret;
}

function getRevokedStore(): Map<string, number> {
  if (!globalThis._starkRevokedTokens) {
    globalThis._starkRevokedTokens = new Map<string, number>();
  }
  return globalThis._starkRevokedTokens;
}

function pruneRevokedTokens(): void {
  const store = getRevokedStore();
  const now = Date.now();
  for (const [jti, exp] of store.entries()) {
    if (exp <= now) {
      store.delete(jti);
    }
  }
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = (await scryptAsync(password, salt, KEY_LENGTH)) as Buffer;
  return `${salt}:${derived.toString('hex')}`;
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, hexKey] = parts;
  if (!salt || !hexKey) return false;
  const expected = Buffer.from(hexKey, 'hex');
  const derived = (await scryptAsync(password, salt, expected.length)) as Buffer;
  if (expected.length !== derived.length) return false;
  return crypto.timingSafeEqual(expected, derived);
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function signSessionToken(
  user: Omit<SessionPayload, 'jti' | 'exp'>,
  ttlMs: number = SESSION_TTL_MS,
): string {
  const payload: SessionPayload = {
    ...user,
    jti: crypto.randomUUID(),
    exp: Date.now() + ttlMs,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${signature}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, providedSig] = parts;
  if (!encodedPayload || !providedSig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encodedPayload)
    .digest('base64url');

  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  const providedBuf = Buffer.from(providedSig, 'utf8');
  if (expectedBuf.length !== providedBuf.length) return null;
  if (!crypto.timingSafeEqual(expectedBuf, providedBuf)) return null;

  let payload: SessionPayload;
  try {
    payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8')) as SessionPayload;
  } catch {
    return null;
  }

  if (!payload || typeof payload.exp !== 'number' || typeof payload.jti !== 'string') {
    return null;
  }
  if (payload.exp <= Date.now()) {
    return null;
  }

  pruneRevokedTokens();
  if (getRevokedStore().has(payload.jti)) {
    return null;
  }

  return payload;
}

export function revokeSessionToken(jti: string, exp: number): void {
  pruneRevokedTokens();
  getRevokedStore().set(jti, exp);
}

export function sanitizeUser<T extends { passwordHash?: string | null }>(
  user: T,
): Omit<T, 'passwordHash'> {
  const { passwordHash: _omit, ...safe } = user;
  return safe;
}

import type { Request, Response, NextFunction } from 'express';

export interface SafeUserRecord {
  id: number;
  uid: string;
  email: string;
  displayName: string;
  authProvider: string;
  role: 'student' | 'teacher' | 'admin';
  learningLevel: string;
  dailyGoalMinutes: number;
  streakDays: number;
  totalHours: number;
  bio: string;
  avatarUrl: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface AuthRequest extends Request {
  dbUser?: SafeUserRecord;
}

declare global {
  var _starkWorkspaceUser: SafeUserRecord | undefined;
}

export function getWorkspaceUser(): SafeUserRecord {
  if (!globalThis._starkWorkspaceUser) {
    const now = new Date();
    globalThis._starkWorkspaceUser = {
      id: 1,
      uid: 'workspace_default',
      email: (process.env['ADMIN_EMAIL'] ?? 'naseerhusain1068@gmail.com').trim().toLowerCase(),
      displayName: 'Naseer Husain',
      authProvider: 'open',
      role: 'admin',
      learningLevel: 'Intermediate',
      dailyGoalMinutes: 60,
      streakDays: 1,
      totalHours: 0,
      bio: '',
      avatarUrl: '',
      createdAt: now,
      updatedAt: now,
    };
  }
  return globalThis._starkWorkspaceUser;
}

export function updateWorkspaceUser(
  patch: Partial<Pick<SafeUserRecord, 'displayName' | 'bio' | 'dailyGoalMinutes'>>,
): SafeUserRecord {
  const user = getWorkspaceUser();
  if (patch.displayName !== undefined) user.displayName = patch.displayName;
  if (patch.bio !== undefined) user.bio = patch.bio;
  if (patch.dailyGoalMinutes !== undefined) user.dailyGoalMinutes = patch.dailyGoalMinutes;
  user.updatedAt = new Date();
  return user;
}

export const requireAuth = (
  req: AuthRequest,
  _res: Response,
  next: NextFunction,
): void => {
  req.dbUser = { ...getWorkspaceUser() };
  next();
};

export const requireRole = (..._allowedRoles: string[]) => {
  return (_req: AuthRequest, _res: Response, next: NextFunction): void => {
    next();
  };
};

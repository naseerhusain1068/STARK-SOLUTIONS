import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import multer from 'multer';
import { z } from 'zod';
import { and, count, desc, eq, inArray, or } from 'drizzle-orm';
import { db } from './src/db/index.ts';
import {
  assessmentAttempts,
  assessments,
  classEnrollments,
  contactInquiries,
  courses,
  learningProgress,
  questions,
  recommendations,
  studentAnswers,
  studyMaterials,
  subjects,
  teacherClasses,
  topics,
  tutorMessages,
  users,
  userSessions,
} from './src/db/schema.ts';
import { ensureCurriculumSeeded, recomputeRecommendationsForUser } from './src/db/seed.ts';
import {
  createDatabaseSession,
  requireAuth,
  requireRole,
  type AuthRequest,
} from './src/middleware/auth.ts';
import {
  generateSessionToken,
  hashPassword,
  sanitizeUser,
  verifyPassword,
} from './src/lib/session-crypto.ts';
import {
  analyzeDocumentWithAI,
  answerQuestionAboutNotes,
  generateQuizQuestions,
  generateTutorReply,
  summarizeNotes,
} from './src/lib/gemini.ts';
import {
  classifyLearningLevel,
  computePerformancePrediction,
  determineAdaptiveDifficulty,
} from './src/lib/ml.ts';
import { checkSupabaseConnectivity } from './src/lib/supabase-server.ts';

const app = express();
const PORT = Number(process.env['PORT'] ?? 3000);
const isProduction = process.env['NODE_ENV'] === 'production';

app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '4mb' }));

// File upload middleware (in-memory only, strict size and type allowlist)
const ALLOWED_UPLOAD_MIMES = new Set(['application/pdf', 'text/plain', 'text/markdown']);
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const validExt = ['.pdf', '.txt', '.md'].includes(ext);
    if (ALLOWED_UPLOAD_MIMES.has(file.mimetype) || validExt) {
      cb(null, true);
    } else {
      cb(new Error('Only PDF, TXT, and Markdown files are supported.'));
    }
  },
});

// Lazy seed helper (never runs at startup or probes DB eagerly)
async function safeEnsureSeed(_req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    await ensureCurriculumSeeded();
    next();
  } catch (error) {
    console.error('Lazy seed error:', error);
    next();
  }
}

function handleError(res: Response, error: unknown, fallback = 'Request failed.'): void {
  if (error instanceof z.ZodError) {
    res.status(400).json({ error: error.issues[0]?.message ?? 'Invalid input payload.' });
    return;
  }
  const msg = error instanceof Error ? error.message : fallback;
  console.error('[API ERROR]', error);
  res.status(500).json({ error: msg || fallback });
}

function parseIntId(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const n = Number(raw);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

// ---------------------------------------------------------------------------
// Public endpoints
// ---------------------------------------------------------------------------

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.get('/api/admin/supabase/status', requireAuth, requireRole('admin'), async (_req, res) => {
  try {
    const status = await checkSupabaseConnectivity();
    res.json(status);
  } catch (error) {
    handleError(res, error, 'Unable to check Supabase status.');
  }
});

app.get('/api/public/catalog', safeEnsureSeed, async (_req, res) => {
  try {
    const subjectRows = await db.select().from(subjects).orderBy(subjects.id);
    const topicCounts = await db.select().from(topics);
    const courseRows = await db.select().from(courses);
    const [{ value: assessmentCount }] = await db.select({ value: count() }).from(assessments);

    const enriched = subjectRows.map((s) => ({
      id: s.id,
      slug: s.slug,
      name: s.name,
      category: s.category,
      difficulty: s.difficulty,
      description: s.description,
      imageUrl: s.imageUrl,
      accentHex: s.accentHex,
      topicsCount: topicCounts.filter((t) => t.subjectId === s.id).length,
      coursesCount: courseRows.filter((c) => c.subjectId === s.id).length,
    }));

    res.json({
      subjects: enriched,
      stats: {
        subjects: subjectRows.length,
        topics: topicCounts.length,
        courses: courseRows.length,
        assessments: assessmentCount,
      },
    });
  } catch (error) {
    handleError(res, error, 'Unable to load catalog.');
  }
});

const contactSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(180),
  message: z.string().trim().min(10).max(2000),
});

app.post('/api/contact', async (req, res) => {
  try {
    const data = contactSchema.parse(req.body);
    await db.insert(contactInquiries).values(data);
    res.status(201).json({ message: 'Your inquiry has been received. Our team will respond shortly.' });
  } catch (error) {
    handleError(res, error, 'Failed to submit inquiry.');
  }
});

// ---------------------------------------------------------------------------
// Database-Backed Authentication (No External OAuth Popup Required)
// ---------------------------------------------------------------------------

const INITIAL_ADMIN_EMAIL = (process.env['ADMIN_EMAIL'] ?? 'naseerhusain1068@gmail.com')
  .trim()
  .toLowerCase();

const registerSchema = z.object({
  displayName: z.string().trim().min(2, 'Name must be at least 2 characters.').max(80),
  email: z.string().trim().email('Please enter a valid email address.').max(180),
  password: z.string().min(6, 'Password must be at least 6 characters.').max(128),
  role: z.enum(['student', 'teacher']).default('student'),
});

const loginSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.').max(180),
  password: z.string().min(1, 'Please enter your password.').max(128),
});

function ensureDbConfigured(res: Response): boolean {
  if (!process.env['SQL_HOST'] || !process.env['SQL_DB_NAME']) {
    res.status(503).json({
      error:
        'Database is not configured on this server. Set SQL_HOST, SQL_USER, SQL_PASSWORD, and SQL_DB_NAME (plus SQL_PORT and SQL_SSL=require for Supabase) in your hosting environment variables.',
    });
    return false;
  }
  return true;
}

app.post('/api/auth/register', async (req, res) => {
  if (!ensureDbConfigured(res)) return;
  try {
    const data = registerSchema.parse(req.body);
    const normalizedEmail = data.email.toLowerCase();

    const existingRows = await db
      .select()
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    let account = existingRows[0];
    if (account) {
      // Allow a passwordless legacy account (created prior to DB auth) to set its password once
      if (account.passwordHash) {
        res.status(409).json({ error: 'An account with this email already exists. Please sign in.' });
        return;
      }
      const passwordHash = await hashPassword(data.password);
      const [claimed] = await db
        .update(users)
        .set({
          displayName: data.displayName || account.displayName,
          passwordHash,
          authProvider: 'database',
          updatedAt: new Date(),
        })
        .where(eq(users.id, account.id))
        .returning();
      account = claimed;
    } else {
      const passwordHash = await hashPassword(data.password);
      const uid = `db_${crypto.randomUUID()}`;
      const assignedRole =
        normalizedEmail === INITIAL_ADMIN_EMAIL ? 'admin' : data.role;
      const [created] = await db
        .insert(users)
        .values({
          uid,
          email: normalizedEmail,
          displayName: data.displayName,
          passwordHash,
          authProvider: 'database',
          role: assignedRole,
          learningLevel: 'Intermediate',
          dailyGoalMinutes: 60,
          streakDays: 1,
          totalHours: 0,
        })
        .returning();
      account = created;
    }

    const token = generateSessionToken();
    await createDatabaseSession(account.id, token);
    res.status(201).json({ token, user: sanitizeUser(account) });
  } catch (error) {
    handleError(res, error, 'Unable to create account.');
  }
});

app.post('/api/auth/login', async (req, res) => {
  if (!ensureDbConfigured(res)) return;
  try {
    const data = loginSchema.parse(req.body);
    const normalizedEmail = data.email.toLowerCase();

    const rows = await db
      .select()
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    const account = rows[0];
    if (!account) {
      res.status(401).json({ error: 'No account found with that email. Please create one first.' });
      return;
    }

    if (!account.passwordHash) {
      res.status(409).json({
        error: 'This account does not have a password yet. Switch to Create Account with this email to set your password.',
      });
      return;
    }

    const valid = await verifyPassword(data.password, account.passwordHash);
    if (!valid) {
      res.status(401).json({ error: 'Incorrect email or password.' });
      return;
    }

    const token = generateSessionToken();
    await createDatabaseSession(account.id, token);
    res.json({ token, user: sanitizeUser(account) });
  } catch (error) {
    handleError(res, error, 'Unable to sign in.');
  }
});

app.post('/api/auth/guest', async (_req, res) => {
  if (!ensureDbConfigured(res)) return;
  try {
    const suffix = crypto.randomBytes(3).toString('hex');
    const uid = `guest_${crypto.randomUUID()}`;
    const [guestUser] = await db
      .insert(users)
      .values({
        uid,
        email: `guest-${suffix}@studyai.local`,
        displayName: `Scholar ${suffix.toUpperCase()}`,
        passwordHash: null,
        authProvider: 'guest',
        role: 'student',
        learningLevel: 'Intermediate',
        dailyGoalMinutes: 60,
        streakDays: 1,
        totalHours: 0,
      })
      .returning();

    const token = generateSessionToken();
    await createDatabaseSession(guestUser.id, token);
    res.status(201).json({ token, user: sanitizeUser(guestUser) });
  } catch (error) {
    handleError(res, error, 'Unable to open student workspace.');
  }
});

app.post('/api/auth/logout', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (req.sessionTokenHash) {
      await db.delete(userSessions).where(eq(userSessions.tokenHash, req.sessionTokenHash));
    }
    res.json({ ok: true });
  } catch (error) {
    handleError(res, error, 'Failed to sign out.');
  }
});

// ---------------------------------------------------------------------------
// Authenticated profile
// ---------------------------------------------------------------------------

app.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
  res.json({ user: req.dbUser });
});

const updateProfileSchema = z.object({
  displayName: z.string().trim().min(2).max(80).optional(),
  bio: z.string().trim().max(400).optional(),
  dailyGoalMinutes: z.number().int().min(10).max(480).optional(),
});

app.patch('/api/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const data = updateProfileSchema.parse(req.body);
    const user = req.dbUser!;
    const [updated] = await db
      .update(users)
      .set({
        displayName: data.displayName ?? user.displayName,
        bio: data.bio ?? user.bio,
        dailyGoalMinutes: data.dailyGoalMinutes ?? user.dailyGoalMinutes,
        updatedAt: new Date(),
      })
      .where(eq(users.id, user.id))
      .returning();
    res.json({ user: sanitizeUser(updated) });
  } catch (error) {
    handleError(res, error, 'Failed to update profile.');
  }
});

// ---------------------------------------------------------------------------
// Student Dashboard & Recommendations
// ---------------------------------------------------------------------------

app.get('/api/dashboard', requireAuth, safeEnsureSeed, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const allSubjects = await db.select().from(subjects).orderBy(subjects.id);
    const allTopics = await db.select().from(topics);
    const allCourses = await db.select().from(courses);
    const allAssessments = await db.select().from(assessments);

    const progressRows = await db
      .select()
      .from(learningProgress)
      .where(eq(learningProgress.userId, user.id));

    const attemptRows = await db
      .select()
      .from(assessmentAttempts)
      .where(eq(assessmentAttempts.userId, user.id))
      .orderBy(desc(assessmentAttempts.completedAt));

    let recRows = await db
      .select()
      .from(recommendations)
      .where(and(eq(recommendations.userId, user.id), eq(recommendations.status, 'active')))
      .orderBy(desc(recommendations.createdAt));

    if (recRows.length === 0) {
      await recomputeRecommendationsForUser(user.id);
      recRows = await db
        .select()
        .from(recommendations)
        .where(and(eq(recommendations.userId, user.id), eq(recommendations.status, 'active')))
        .orderBy(desc(recommendations.createdAt));
    }

    const completedTopics = progressRows.filter((p) => p.status === 'completed').length;
    const avgScore =
      attemptRows.length > 0
        ? Math.round(attemptRows.reduce((s, a) => s + a.scorePercent, 0) / attemptRows.length)
        : 0;

    const subjectPerformance = allSubjects.map((subj) => {
      const subjTopicIds = new Set(allTopics.filter((t) => t.subjectId === subj.id).map((t) => t.id));
      const completedInSubj = progressRows.filter(
        (p) => subjTopicIds.has(p.topicId) && p.status === 'completed',
      ).length;
      const subjAssessmentIds = new Set(allAssessments.filter((a) => a.subjectId === subj.id).map((a) => a.id));
      const subjAttempts = attemptRows.filter((a) => subjAssessmentIds.has(a.assessmentId));
      const subjAvg =
        subjAttempts.length > 0
          ? Math.round(subjAttempts.reduce((s, a) => s + a.scorePercent, 0) / subjAttempts.length)
          : 0;

      return {
        id: subj.id,
        name: subj.name,
        avgScore: subjAvg,
        attemptsCount: subjAttempts.length,
        completedTopics: completedInSubj,
        totalTopics: subjTopicIds.size,
      };
    });

    const enrolledSubjectIds = new Set([
      ...progressRows.map((p) => p.subjectId),
      ...attemptRows
        .map((a) => allAssessments.find((x) => x.id === a.assessmentId)?.subjectId)
        .filter((x): x is number => typeof x === 'number'),
    ]);

    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const todayMinutes = progressRows
      .filter((p) => p.lastAccessedAt >= todayStart)
      .reduce((sum, p) => sum + p.timeSpentMinutes, 0);

    // Recent attempts joined with assessment title
    const recentAttempts = attemptRows.slice(0, 6).map((a) => {
      const meta = allAssessments.find((x) => x.id === a.assessmentId);
      const subj = meta ? allSubjects.find((s) => s.id === meta.subjectId) : undefined;
      return {
        id: a.id,
        assessmentId: a.assessmentId,
        title: meta?.title ?? 'Assessment',
        subjectName: subj?.name ?? 'General',
        scorePercent: Math.round(a.scorePercent),
        correctCount: a.correctCount,
        totalCount: a.totalCount,
        difficultyAchieved: a.difficultyAchieved,
        completedAt: a.completedAt,
      };
    });

    const prediction = computePerformancePrediction(
      attemptRows
        .slice()
        .reverse()
        .map((a) => {
          const meta = allAssessments.find((x) => x.id === a.assessmentId);
          const subj = meta ? allSubjects.find((s) => s.id === meta.subjectId) : undefined;
          return {
            scorePercent: a.scorePercent,
            completedAt: a.completedAt,
            durationSec: a.durationSec,
            subjectName: subj?.name ?? 'General',
            difficulty: a.difficultyAchieved,
          };
        }),
    );

    res.json({
      user,
      kpis: {
        totalHours: Number(user.totalHours.toFixed(1)),
        coursesEnrolled: Math.max(enrolledSubjectIds.size, Math.min(allCourses.length, completedTopics > 0 ? 1 : 0)),
        totalCoursesAvailable: allCourses.length,
        topicsCompleted: completedTopics,
        totalTopics: allTopics.length,
        avgScore,
        assessmentsTaken: attemptRows.length,
        learningLevel: user.learningLevel,
        streakDays: user.streakDays,
        dailyGoalMinutes: user.dailyGoalMinutes,
        todayMinutes,
      },
      subjectPerformance,
      recentAttempts,
      recommendations: recRows,
      prediction,
    });
  } catch (error) {
    handleError(res, error, 'Unable to load dashboard.');
  }
});

app.post('/api/recommendations/:id/status', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = parseIntId(String(req.params['id'] ?? ''));
    if (!id) {
      res.status(400).json({ error: 'Invalid recommendation ID.' });
      return;
    }
    const schema = z.object({ status: z.enum(['active', 'completed', 'dismissed']) });
    const { status } = schema.parse(req.body);
    const [updated] = await db
      .update(recommendations)
      .set({ status })
      .where(and(eq(recommendations.id, id), eq(recommendations.userId, req.dbUser!.id)))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Recommendation not found.' });
      return;
    }
    res.json({ recommendation: updated });
  } catch (error) {
    handleError(res, error, 'Failed to update recommendation.');
  }
});

// ---------------------------------------------------------------------------
// Curriculum & Learning Hub
// ---------------------------------------------------------------------------

app.get('/api/curriculum', requireAuth, safeEnsureSeed, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const allSubjects = await db.select().from(subjects).orderBy(subjects.id);
    const allTopics = await db.select().from(topics).orderBy(topics.orderIndex);
    const allCourses = await db.select().from(courses).orderBy(courses.id);
    const progressRows = await db
      .select()
      .from(learningProgress)
      .where(eq(learningProgress.userId, userId));

    const progressMap = new Map(progressRows.map((p) => [p.topicId, p]));

    const structured = allSubjects.map((s) => ({
      ...s,
      courses: allCourses.filter((c) => c.subjectId === s.id),
      topics: allTopics
        .filter((t) => t.subjectId === s.id)
        .map((t) => ({
          ...t,
          progress: progressMap.get(t.id) ?? {
            status: 'not_started',
            masteryScore: 0,
            timeSpentMinutes: 0,
          },
        })),
    }));

    res.json({ subjects: structured });
  } catch (error) {
    handleError(res, error, 'Unable to load curriculum.');
  }
});

const topicProgressSchema = z.object({
  topicId: z.number().int().positive(),
  status: z.enum(['not_started', 'in_progress', 'completed']),
  minutesAdded: z.number().int().min(0).max(240).default(15),
});

app.post('/api/progress/topic', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const data = topicProgressSchema.parse(req.body);
    const [topicRow] = await db.select().from(topics).where(eq(topics.id, data.topicId)).limit(1);
    if (!topicRow) {
      res.status(404).json({ error: 'Topic not found.' });
      return;
    }

    const existing = await db
      .select()
      .from(learningProgress)
      .where(and(eq(learningProgress.userId, user.id), eq(learningProgress.topicId, topicRow.id)))
      .limit(1);

    const masteryScore = data.status === 'completed' ? 100 : data.status === 'in_progress' ? 50 : 0;
    const prevMinutes = existing[0]?.timeSpentMinutes ?? 0;

    const [saved] = await db
      .insert(learningProgress)
      .values({
        userId: user.id,
        subjectId: topicRow.subjectId,
        topicId: topicRow.id,
        status: data.status,
        masteryScore,
        timeSpentMinutes: prevMinutes + data.minutesAdded,
        lastAccessedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [learningProgress.userId, learningProgress.topicId],
        set: {
          status: data.status,
          masteryScore: Math.max(masteryScore, existing[0]?.masteryScore ?? 0),
          timeSpentMinutes: prevMinutes + data.minutesAdded,
          lastAccessedAt: new Date(),
        },
      })
      .returning();

    // Update user total hours & streak
    const addedHours = data.minutesAdded / 60;
    const completedCount = (
      await db
        .select()
        .from(learningProgress)
        .where(and(eq(learningProgress.userId, user.id), eq(learningProgress.status, 'completed')))
    ).length;

    const attempts = await db
      .select()
      .from(assessmentAttempts)
      .where(eq(assessmentAttempts.userId, user.id));
    const avgScore =
      attempts.length > 0 ? attempts.reduce((s, a) => s + a.scorePercent, 0) / attempts.length : 0;

    await db
      .update(users)
      .set({
        totalHours: Number((user.totalHours + addedHours).toFixed(2)),
        streakDays: Math.max(1, user.streakDays),
        learningLevel: classifyLearningLevel(avgScore, completedCount),
        updatedAt: new Date(),
      })
      .where(eq(users.id, user.id));

    await recomputeRecommendationsForUser(user.id);
    res.json({ progress: saved });
  } catch (error) {
    handleError(res, error, 'Failed to save topic progress.');
  }
});

// ---------------------------------------------------------------------------
// Assessments (Smart Assessment Center)
// ---------------------------------------------------------------------------

app.get('/api/assessments', requireAuth, safeEnsureSeed, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const allSubjects = await db.select().from(subjects);
    const allAssessments = await db.select().from(assessments).orderBy(desc(assessments.createdAt));
    const attempts = await db
      .select()
      .from(assessmentAttempts)
      .where(eq(assessmentAttempts.userId, userId))
      .orderBy(desc(assessmentAttempts.completedAt));

    const payload = allAssessments.map((a) => {
      const subj = allSubjects.find((s) => s.id === a.subjectId);
      const userAttempts = attempts.filter((att) => att.assessmentId === a.id);
      return {
        ...a,
        subjectName: subj?.name ?? 'General',
        attemptsCount: userAttempts.length,
        bestScore:
          userAttempts.length > 0 ? Math.round(Math.max(...userAttempts.map((x) => x.scorePercent))) : null,
        lastScore: userAttempts[0] ? Math.round(userAttempts[0].scorePercent) : null,
      };
    });

    res.json({ assessments: payload });
  } catch (error) {
    handleError(res, error, 'Unable to load assessments.');
  }
});

app.get('/api/assessments/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = parseIntId(String(req.params['id'] ?? ''));
    if (!id) {
      res.status(400).json({ error: 'Invalid assessment ID.' });
      return;
    }
    const [assessment] = await db.select().from(assessments).where(eq(assessments.id, id)).limit(1);
    if (!assessment) {
      res.status(404).json({ error: 'Assessment not found.' });
      return;
    }
    const [subject] = await db
      .select()
      .from(subjects)
      .where(eq(subjects.id, assessment.subjectId))
      .limit(1);
    const qRows = await db
      .select()
      .from(questions)
      .where(eq(questions.assessmentId, assessment.id))
      .orderBy(questions.orderIndex);

    // Do not expose correctIndex prior to submission
    const safeQuestions = qRows.map((q) => ({
      id: q.id,
      questionText: q.questionText,
      options: q.options,
      difficulty: q.difficulty,
      orderIndex: q.orderIndex,
    }));

    res.json({
      assessment: {
        ...assessment,
        subjectName: subject?.name ?? 'General',
      },
      questions: safeQuestions,
    });
  } catch (error) {
    handleError(res, error, 'Failed to load assessment.');
  }
});

const generateAssessmentSchema = z.object({
  subjectId: z.number().int().positive(),
  topicTitle: z.string().trim().min(2).max(120),
  difficulty: z.enum(['Beginner', 'Intermediate', 'Advanced']),
  questionCount: z.number().int().min(3).max(10).default(5),
});

app.post('/api/assessments/generate', requireAuth, async (req: AuthRequest, res) => {
  try {
    const data = generateAssessmentSchema.parse(req.body);
    const [subject] = await db.select().from(subjects).where(eq(subjects.id, data.subjectId)).limit(1);
    if (!subject) {
      res.status(404).json({ error: 'Subject not found.' });
      return;
    }

    const generated = await generateQuizQuestions({
      subject: subject.name,
      topic: data.topicTitle,
      difficulty: data.difficulty,
      count: data.questionCount,
    });

    const [createdAssessment] = await db
      .insert(assessments)
      .values({
        title: `${data.topicTitle} (${data.difficulty})`,
        description: `AI-generated adaptive assessment covering ${data.topicTitle} in ${subject.name}.`,
        subjectId: subject.id,
        difficulty: data.difficulty,
        durationMinutes: Math.max(8, generated.length * 2),
        totalQuestions: generated.length,
        createdByUserId: req.dbUser!.id,
        isAiGenerated: true,
      })
      .returning();

    const savedQuestions = [];
    for (let i = 0; i < generated.length; i++) {
      const q = generated[i];
      const [insertedQ] = await db
        .insert(questions)
        .values({
          assessmentId: createdAssessment.id,
          questionText: q.questionText,
          options: q.options,
          correctIndex: q.correctIndex,
          explanation: q.explanation,
          difficulty: q.difficulty,
          orderIndex: i + 1,
        })
        .returning();
      savedQuestions.push({
        id: insertedQ.id,
        questionText: insertedQ.questionText,
        options: insertedQ.options,
        difficulty: insertedQ.difficulty,
        orderIndex: insertedQ.orderIndex,
      });
    }

    res.status(201).json({
      assessment: { ...createdAssessment, subjectName: subject.name },
      questions: savedQuestions,
    });
  } catch (error) {
    handleError(res, error, 'Failed to generate AI assessment.');
  }
});

const submitAssessmentSchema = z.object({
  durationSec: z.number().int().min(0).max(14400).default(0),
  answers: z
    .array(
      z.object({
        questionId: z.number().int().positive(),
        selectedIndex: z.number().int().min(-1).max(3),
        timeSpentSec: z.number().int().min(0).max(600).default(0),
      }),
    )
    .min(1),
});

app.post('/api/assessments/:id/submit', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = parseIntId(String(req.params['id'] ?? ''));
    if (!id) {
      res.status(400).json({ error: 'Invalid assessment ID.' });
      return;
    }
    const payload = submitAssessmentSchema.parse(req.body);
    const user = req.dbUser!;

    const [assessment] = await db.select().from(assessments).where(eq(assessments.id, id)).limit(1);
    if (!assessment) {
      res.status(404).json({ error: 'Assessment not found.' });
      return;
    }

    const qRows = await db
      .select()
      .from(questions)
      .where(eq(questions.assessmentId, assessment.id))
      .orderBy(questions.orderIndex);

    const allTopics = await db.select().from(topics);
    const topicMap = new Map(allTopics.map((t) => [t.id, t.title]));
    const answerMap = new Map(payload.answers.map((a) => [a.questionId, a]));

    let correctCount = 0;
    let streakRight = 0;
    let streakWrong = 0;
    let adaptiveDiff: 'Beginner' | 'Intermediate' | 'Advanced' =
      assessment.difficulty === 'Beginner' || assessment.difficulty === 'Advanced'
        ? assessment.difficulty
        : 'Intermediate';

    const weakTopicTitles = new Set<string>();
    const breakdown = qRows.map((q) => {
      const ans = answerMap.get(q.id);
      const selectedIndex = ans?.selectedIndex ?? -1;
      const isCorrect = selectedIndex === q.correctIndex;
      if (isCorrect) {
        correctCount++;
        streakRight++;
        streakWrong = 0;
      } else {
        streakWrong++;
        streakRight = 0;
        if (q.topicId && topicMap.has(q.topicId)) {
          weakTopicTitles.add(topicMap.get(q.topicId)!);
        }
      }
      adaptiveDiff = determineAdaptiveDifficulty(adaptiveDiff, streakRight, streakWrong);

      return {
        questionId: q.id,
        questionText: q.questionText,
        options: q.options,
        selectedIndex,
        correctIndex: q.correctIndex,
        isCorrect,
        explanation: q.explanation,
        difficulty: q.difficulty,
        timeSpentSec: ans?.timeSpentSec ?? 0,
      };
    });

    const totalCount = qRows.length || 1;
    const scorePercent = Number(((correctCount / totalCount) * 100).toFixed(1));
    const weakTopics = Array.from(weakTopicTitles);

    const [attempt] = await db
      .insert(assessmentAttempts)
      .values({
        assessmentId: assessment.id,
        userId: user.id,
        scorePercent,
        correctCount,
        totalCount,
        difficultyAchieved: adaptiveDiff,
        durationSec: payload.durationSec,
        weakTopics,
      })
      .returning();

    for (const item of breakdown) {
      await db.insert(studentAnswers).values({
        assessmentId: assessment.id,
        attemptId: attempt.id,
        userId: user.id,
        questionId: item.questionId,
        selectedIndex: item.selectedIndex,
        isCorrect: item.isCorrect,
        timeSpentSec: item.timeSpentSec,
      });
    }

    // Update user learning level & hours
    const allAttempts = await db
      .select()
      .from(assessmentAttempts)
      .where(eq(assessmentAttempts.userId, user.id));
    const avgScore = allAttempts.reduce((s, a) => s + a.scorePercent, 0) / allAttempts.length;
    const completedTopicsCount = (
      await db
        .select()
        .from(learningProgress)
        .where(and(eq(learningProgress.userId, user.id), eq(learningProgress.status, 'completed')))
    ).length;

    await db
      .update(users)
      .set({
        totalHours: Number((user.totalHours + Math.max(0.1, payload.durationSec / 3600)).toFixed(2)),
        streakDays: Math.max(1, user.streakDays),
        learningLevel: classifyLearningLevel(avgScore, completedTopicsCount),
        updatedAt: new Date(),
      })
      .where(eq(users.id, user.id));

    await recomputeRecommendationsForUser(user.id);

    res.json({
      attempt,
      breakdown,
      summary: {
        scorePercent: Math.round(scorePercent),
        correctCount,
        totalCount,
        adaptiveNextLevel: adaptiveDiff,
        weakTopics,
      },
    });
  } catch (error) {
    handleError(res, error, 'Failed to evaluate assessment.');
  }
});

// ---------------------------------------------------------------------------
// AI Performance Analytics
// ---------------------------------------------------------------------------

app.get('/api/analytics', requireAuth, safeEnsureSeed, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const allSubjects = await db.select().from(subjects).orderBy(subjects.id);
    const allTopics = await db.select().from(topics);
    const allAssessments = await db.select().from(assessments);

    const attempts = await db
      .select()
      .from(assessmentAttempts)
      .where(eq(assessmentAttempts.userId, userId))
      .orderBy(assessmentAttempts.completedAt);

    const progressRows = await db
      .select()
      .from(learningProgress)
      .where(eq(learningProgress.userId, userId));

    const answerRows = await db
      .select()
      .from(studentAnswers)
      .where(eq(studentAnswers.userId, userId));

    const accuracyPercent =
      answerRows.length > 0
        ? Math.round((answerRows.filter((a) => a.isCorrect).length / answerRows.length) * 100)
        : 0;

    const subjectStats = allSubjects.map((s) => {
      const aIds = new Set(allAssessments.filter((a) => a.subjectId === s.id).map((a) => a.id));
      const sAtt = attempts.filter((a) => aIds.has(a.assessmentId));
      const avg =
        sAtt.length > 0 ? Math.round(sAtt.reduce((sum, x) => sum + x.scorePercent, 0) / sAtt.length) : 0;
      const tIds = new Set(allTopics.filter((t) => t.subjectId === s.id).map((t) => t.id));
      const done = progressRows.filter((p) => tIds.has(p.topicId) && p.status === 'completed').length;
      return {
        subject: s.name,
        averageScore: avg,
        attempts: sAtt.length,
        topicMastery: tIds.size > 0 ? Math.round((done / tIds.size) * 100) : 0,
      };
    });

    // Weekly timeline (last 7 days)
    const weeklyMap = new Map<string, { label: string; scores: number[]; minutes: number }>();
    const dayFormatter = new Intl.DateTimeFormat('en-US', { weekday: 'short' });
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      weeklyMap.set(key, { label: dayFormatter.format(d), scores: [], minutes: 0 });
    }
    for (const att of attempts) {
      const key = new Date(att.completedAt).toISOString().slice(0, 10);
      if (weeklyMap.has(key)) {
        weeklyMap.get(key)!.scores.push(att.scorePercent);
        weeklyMap.get(key)!.minutes += Math.round(att.durationSec / 60);
      }
    }
    for (const lp of progressRows) {
      const key = new Date(lp.lastAccessedAt).toISOString().slice(0, 10);
      if (weeklyMap.has(key)) {
        weeklyMap.get(key)!.minutes += lp.timeSpentMinutes;
      }
    }

    const weeklyProgress = Array.from(weeklyMap.values()).map((entry) => ({
      label: entry.label,
      avgScore:
        entry.scores.length > 0
          ? Math.round(entry.scores.reduce((a, b) => a + b, 0) / entry.scores.length)
          : null,
      studyMinutes: entry.minutes,
    }));

    // Monthly series (attempts aggregated chronologically across last 6 months)
    const monthFormatter = new Intl.DateTimeFormat('en-US', { month: 'short' });
    const monthlyBuckets = new Map<string, { label: string; scores: number[] }>();
    for (let i = 5; i >= 0; i--) {
      const d = new Date();
      d.setMonth(d.getMonth() - i);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      monthlyBuckets.set(key, { label: monthFormatter.format(d), scores: [] });
    }
    for (const att of attempts) {
      const d = new Date(att.completedAt);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      if (monthlyBuckets.has(key)) {
        monthlyBuckets.get(key)!.scores.push(att.scorePercent);
      }
    }
    const monthlyProgress = Array.from(monthlyBuckets.values()).map((b) => ({
      label: b.label,
      avgScore:
        b.scores.length > 0 ? Math.round(b.scores.reduce((x, y) => x + y, 0) / b.scores.length) : null,
      attempts: b.scores.length,
    }));

    const prediction = computePerformancePrediction(
      attempts.map((a) => {
        const meta = allAssessments.find((x) => x.id === a.assessmentId);
        const subj = meta ? allSubjects.find((s) => s.id === meta.subjectId) : undefined;
        return {
          scorePercent: a.scorePercent,
          completedAt: a.completedAt,
          durationSec: a.durationSec,
          subjectName: subj?.name ?? 'General',
          difficulty: a.difficultyAchieved,
        };
      }),
    );

    const scoreHistory = attempts.map((a, idx) => ({
      label: `Attempt ${idx + 1}`,
      score: Math.round(a.scorePercent),
      date: a.completedAt,
    }));

    res.json({
      accuracyPercent,
      totalAttempts: attempts.length,
      totalQuestionsAnswered: answerRows.length,
      subjectStats,
      weeklyProgress,
      monthlyProgress,
      scoreHistory,
      prediction,
    });
  } catch (error) {
    handleError(res, error, 'Unable to load analytics.');
  }
});

// ---------------------------------------------------------------------------
// STARK AI Tutor
// ---------------------------------------------------------------------------

app.get('/api/tutor/messages', requireAuth, async (req: AuthRequest, res) => {
  try {
    const messages = await db
      .select()
      .from(tutorMessages)
      .where(eq(tutorMessages.userId, req.dbUser!.id))
      .orderBy(tutorMessages.createdAt);
    res.json({ messages });
  } catch (error) {
    handleError(res, error, 'Failed to fetch tutor conversation.');
  }
});

const tutorChatSchema = z.object({
  message: z.string().trim().min(1).max(3000),
  topicContext: z.string().trim().max(120).optional(),
});

app.post('/api/tutor/chat', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const data = tutorChatSchema.parse(req.body);

    const history = await db
      .select()
      .from(tutorMessages)
      .where(eq(tutorMessages.userId, user.id))
      .orderBy(tutorMessages.createdAt);

    const recentAttempts = await db
      .select()
      .from(assessmentAttempts)
      .where(eq(assessmentAttempts.userId, user.id))
      .orderBy(desc(assessmentAttempts.completedAt))
      .limit(5);

    const weakTopics = Array.from(
      new Set(recentAttempts.flatMap((a) => a.weakTopics ?? [])),
    ).slice(0, 5);

    const replyText = await generateTutorReply({
      prompt: data.message,
      topicContext: data.topicContext ?? 'General',
      history: history.map((h) => ({
        role: h.role === 'assistant' ? 'assistant' : 'user',
        content: h.content,
      })),
      studentLevel: user.learningLevel,
      weakTopics,
    });

    const [savedUser] = await db
      .insert(tutorMessages)
      .values({
        userId: user.id,
        role: 'user',
        content: data.message,
        topicContext: data.topicContext ?? 'General',
      })
      .returning();

    const [savedAssistant] = await db
      .insert(tutorMessages)
      .values({
        userId: user.id,
        role: 'assistant',
        content: replyText,
        topicContext: data.topicContext ?? 'General',
      })
      .returning();

    res.json({ userMessage: savedUser, assistantMessage: savedAssistant });
  } catch (error) {
    handleError(res, error, 'STARK AI could not process your message right now.');
  }
});

app.delete('/api/tutor/messages', requireAuth, async (req: AuthRequest, res) => {
  try {
    await db.delete(tutorMessages).where(eq(tutorMessages.userId, req.dbUser!.id));
    res.json({ ok: true });
  } catch (error) {
    handleError(res, error, 'Failed to clear conversation.');
  }
});

// ---------------------------------------------------------------------------
// Study Materials & PDF Upload / AI Analysis
// ---------------------------------------------------------------------------

app.get('/api/materials', requireAuth, safeEnsureSeed, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const allSubjects = await db.select().from(subjects);
    const rows =
      user.role === 'admin' || user.role === 'teacher'
        ? await db.select().from(studyMaterials).orderBy(desc(studyMaterials.createdAt))
        : await db
            .select()
            .from(studyMaterials)
            .where(or(eq(studyMaterials.userId, user.id), eq(studyMaterials.isShared, true)))
            .orderBy(desc(studyMaterials.createdAt));

    const enriched = rows.map((m) => ({
      ...m,
      subjectName: allSubjects.find((s) => s.id === m.subjectId)?.name ?? 'General',
    }));

    res.json({ materials: enriched });
  } catch (error) {
    handleError(res, error, 'Failed to load study materials.');
  }
});

app.post(
  '/api/materials/upload',
  requireAuth,
  (req, res, next) => {
    upload.single('file')(req, res, (err) => {
      if (err) {
        res.status(400).json({ error: err.message || 'Invalid file upload.' });
        return;
      }
      next();
    });
  },
  async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'Please select a PDF, TXT, or Markdown file to upload.' });
        return;
      }

      const title = String(req.body?.title ?? file.originalname.replace(/\.[^.]+$/, '')).trim().slice(0, 140);
      const rawSubjectId = req.body?.subjectId ? parseIntId(String(req.body.subjectId)) : null;
      const isShared = user.role === 'teacher' || user.role === 'admin';

      const base64Data = file.buffer.toString('base64');
      const analysis = await analyzeDocumentWithAI({
        base64Data,
        mimeType: file.mimetype || 'application/pdf',
        fileName: file.originalname,
      });

      const wordCount = analysis.extractedText
        .split(/\s+/)
        .filter(Boolean).length;

      const [saved] = await db
        .insert(studyMaterials)
        .values({
          userId: user.id,
          subjectId: rawSubjectId,
          title: title || file.originalname,
          fileName: path.basename(file.originalname),
          mimeType: file.mimetype || 'application/pdf',
          extractedText: analysis.extractedText,
          summary: analysis.summary,
          wordCount,
          isShared,
        })
        .returning();

      res.status(201).json({ material: saved });
    } catch (error) {
      handleError(res, error, 'Document analysis failed.');
    }
  },
);

async function getAccessibleMaterial(materialId: number, user: AuthRequest['dbUser']) {
  const [mat] = await db
    .select()
    .from(studyMaterials)
    .where(eq(studyMaterials.id, materialId))
    .limit(1);
  if (!mat || !user) return null;
  if (mat.isShared || mat.userId === user.id || user.role === 'admin' || user.role === 'teacher') {
    return mat;
  }
  return null;
}

app.post('/api/materials/:id/ask', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = parseIntId(String(req.params['id'] ?? ''));
    if (!id) {
      res.status(400).json({ error: 'Invalid material ID.' });
      return;
    }
    const { question } = z.object({ question: z.string().trim().min(2).max(1000) }).parse(req.body);
    const mat = await getAccessibleMaterial(id, req.dbUser);
    if (!mat) {
      res.status(404).json({ error: 'Study material not found.' });
      return;
    }
    const answer = await answerQuestionAboutNotes({
      title: mat.title,
      notes: mat.extractedText || mat.summary,
      question,
    });
    res.json({ answer });
  } catch (error) {
    handleError(res, error, 'Unable to answer question about notes.');
  }
});

app.post('/api/materials/:id/summarize', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = parseIntId(String(req.params['id'] ?? ''));
    if (!id) {
      res.status(400).json({ error: 'Invalid material ID.' });
      return;
    }
    const mat = await getAccessibleMaterial(id, req.dbUser);
    if (!mat) {
      res.status(404).json({ error: 'Study material not found.' });
      return;
    }
    const summary = await summarizeNotes({
      title: mat.title,
      notes: mat.extractedText || mat.summary,
    });
    await db
      .update(studyMaterials)
      .set({ summary })
      .where(eq(studyMaterials.id, mat.id));
    res.json({ summary });
  } catch (error) {
    handleError(res, error, 'Unable to summarize notes.');
  }
});

app.post('/api/materials/:id/quiz', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = parseIntId(String(req.params['id'] ?? ''));
    if (!id) {
      res.status(400).json({ error: 'Invalid material ID.' });
      return;
    }
    const mat = await getAccessibleMaterial(id, req.dbUser);
    if (!mat) {
      res.status(404).json({ error: 'Study material not found.' });
      return;
    }

    const fallbackSubj = (await db.select().from(subjects).limit(1))[0];
    const subjectId = mat.subjectId ?? fallbackSubj?.id;
    if (!subjectId) {
      res.status(400).json({ error: 'No subjects available to link this quiz.' });
      return;
    }
    const [subj] = await db.select().from(subjects).where(eq(subjects.id, subjectId)).limit(1);

    const generated = await generateQuizQuestions({
      subject: subj?.name ?? 'General',
      topic: mat.title,
      difficulty: 'Intermediate',
      count: 5,
      contextText: mat.extractedText || mat.summary,
    });

    const [createdAssessment] = await db
      .insert(assessments)
      .values({
        title: `Practice Quiz: ${mat.title}`,
        description: `Generated directly from uploaded notes (${mat.fileName}).`,
        subjectId,
        difficulty: 'Intermediate',
        durationMinutes: 10,
        totalQuestions: generated.length,
        createdByUserId: req.dbUser!.id,
        isAiGenerated: true,
      })
      .returning();

    for (let i = 0; i < generated.length; i++) {
      const q = generated[i];
      await db.insert(questions).values({
        assessmentId: createdAssessment.id,
        questionText: q.questionText,
        options: q.options,
        correctIndex: q.correctIndex,
        explanation: q.explanation,
        difficulty: q.difficulty,
        orderIndex: i + 1,
      });
    }

    res.status(201).json({ assessment: createdAssessment });
  } catch (error) {
    handleError(res, error, 'Unable to generate practice quiz from notes.');
  }
});

// ---------------------------------------------------------------------------
// Teacher Dashboard
// ---------------------------------------------------------------------------

app.get('/api/teacher/overview', requireAuth, requireRole('teacher', 'admin'), safeEnsureSeed, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const allSubjects = await db.select().from(subjects);
    const students = await db.select().from(users).where(eq(users.role, 'student'));
    const allAttempts = await db.select().from(assessmentAttempts).orderBy(desc(assessmentAttempts.completedAt));
    const allProgress = await db.select().from(learningProgress);
    const classes =
      user.role === 'admin'
        ? await db.select().from(teacherClasses).orderBy(desc(teacherClasses.createdAt))
        : await db
            .select()
            .from(teacherClasses)
            .where(eq(teacherClasses.teacherUserId, user.id))
            .orderBy(desc(teacherClasses.createdAt));

    const enrollments = classes.length
      ? await db
          .select()
          .from(classEnrollments)
          .where(inArray(classEnrollments.classId, classes.map((c) => c.id)))
      : [];

    const studentSummaries = students.map((st) => {
      const stAttempts = allAttempts.filter((a) => a.userId === st.id);
      const avg =
        stAttempts.length > 0
          ? Math.round(stAttempts.reduce((sum, a) => sum + a.scorePercent, 0) / stAttempts.length)
          : null;
      const doneTopics = allProgress.filter((p) => p.userId === st.id && p.status === 'completed').length;
      return {
        id: st.id,
        displayName: st.displayName,
        email: st.email,
        learningLevel: st.learningLevel,
        totalHours: Number(st.totalHours.toFixed(1)),
        assessmentsTaken: stAttempts.length,
        avgScore: avg,
        topicsCompleted: doneTopics,
        needsSupport: avg !== null && avg < 60,
      };
    });

    const enrichedClasses = classes.map((c) => ({
      ...c,
      subjectName: allSubjects.find((s) => s.id === c.subjectId)?.name ?? 'General',
      studentCount: enrollments.filter((e) => e.classId === c.id).length,
    }));

    const struggling = studentSummaries.filter((s) => s.needsSupport);
    const scoredStudents = studentSummaries.filter((s) => s.avgScore !== null);
    const classAverage =
      scoredStudents.length > 0
        ? Math.round(
            scoredStudents.reduce((sum, s) => sum + (s.avgScore ?? 0), 0) / scoredStudents.length,
          )
        : 0;

    res.json({
      stats: {
        totalStudents: students.length,
        totalClasses: classes.length,
        classAverage,
        strugglingCount: struggling.length,
      },
      classes: enrichedClasses,
      students: studentSummaries,
      strugglingStudents: struggling,
      subjects: allSubjects,
    });
  } catch (error) {
    handleError(res, error, 'Unable to load teacher overview.');
  }
});

const createClassSchema = z.object({
  name: z.string().trim().min(2).max(100),
  subjectId: z.number().int().positive(),
  description: z.string().trim().max(300).default(''),
});

app.post('/api/teacher/classes', requireAuth, requireRole('teacher', 'admin'), async (req: AuthRequest, res) => {
  try {
    const data = createClassSchema.parse(req.body);
    const joinCode = `ST-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const [created] = await db
      .insert(teacherClasses)
      .values({
        name: data.name,
        subjectId: data.subjectId,
        teacherUserId: req.dbUser!.id,
        joinCode,
        description: data.description,
      })
      .returning();
    res.status(201).json({ class: created });
  } catch (error) {
    handleError(res, error, 'Failed to create class.');
  }
});

const createAssessmentSchema = z.object({
  title: z.string().trim().min(3).max(120),
  description: z.string().trim().max(400).default(''),
  subjectId: z.number().int().positive(),
  difficulty: z.enum(['Beginner', 'Intermediate', 'Advanced']),
  durationMinutes: z.number().int().min(3).max(180).default(15),
  questions: z
    .array(
      z.object({
        questionText: z.string().trim().min(5).max(500),
        options: z.array(z.string().trim().min(1).max(200)).length(4),
        correctIndex: z.number().int().min(0).max(3),
        explanation: z.string().trim().min(3).max(500),
      }),
    )
    .min(1)
    .max(20),
});

app.post('/api/teacher/assessments', requireAuth, requireRole('teacher', 'admin'), async (req: AuthRequest, res) => {
  try {
    const data = createAssessmentSchema.parse(req.body);
    const [created] = await db
      .insert(assessments)
      .values({
        title: data.title,
        description: data.description,
        subjectId: data.subjectId,
        difficulty: data.difficulty,
        durationMinutes: data.durationMinutes,
        totalQuestions: data.questions.length,
        createdByUserId: req.dbUser!.id,
        isAiGenerated: false,
      })
      .returning();

    for (let i = 0; i < data.questions.length; i++) {
      const q = data.questions[i];
      await db.insert(questions).values({
        assessmentId: created.id,
        questionText: q.questionText,
        options: q.options,
        correctIndex: q.correctIndex,
        explanation: q.explanation,
        difficulty: data.difficulty,
        orderIndex: i + 1,
      });
    }

    res.status(201).json({ assessment: created });
  } catch (error) {
    handleError(res, error, 'Failed to create assessment.');
  }
});

// ---------------------------------------------------------------------------
// Admin Dashboard
// ---------------------------------------------------------------------------

app.get('/api/admin/overview', requireAuth, requireRole('admin'), safeEnsureSeed, async (_req, res) => {
  try {
    const allUsers = await db.select().from(users).orderBy(desc(users.createdAt));
    const allSubjects = await db.select().from(subjects).orderBy(subjects.id);
    const allAssessments = await db.select().from(assessments).orderBy(desc(assessments.createdAt));
    const allAttempts = await db.select().from(assessmentAttempts);
    const inquiries = await db
      .select()
      .from(contactInquiries)
      .orderBy(desc(contactInquiries.createdAt))
      .limit(20);

    const [{ value: materialCount }] = await db.select({ value: count() }).from(studyMaterials);

    res.json({
      stats: {
        totalUsers: allUsers.length,
        students: allUsers.filter((u) => u.role === 'student').length,
        teachers: allUsers.filter((u) => u.role === 'teacher').length,
        admins: allUsers.filter((u) => u.role === 'admin').length,
        subjects: allSubjects.length,
        assessments: allAssessments.length,
        attempts: allAttempts.length,
        materials: materialCount,
      },
      users: allUsers.map(sanitizeUser),
      subjects: allSubjects,
      assessments: allAssessments.map((a) => ({
        ...a,
        subjectName: allSubjects.find((s) => s.id === a.subjectId)?.name ?? 'General',
      })),
      inquiries,
    });
  } catch (error) {
    handleError(res, error, 'Unable to load admin overview.');
  }
});

app.patch('/api/admin/users/:id/role', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const id = parseIntId(String(req.params['id'] ?? ''));
    if (!id) {
      res.status(400).json({ error: 'Invalid user ID.' });
      return;
    }
    const { role } = z.object({ role: z.enum(['student', 'teacher', 'admin']) }).parse(req.body);
    const [updated] = await db
      .update(users)
      .set({ role, updatedAt: new Date() })
      .where(eq(users.id, id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    res.json({ user: sanitizeUser(updated) });
  } catch (error) {
    handleError(res, error, 'Failed to update user role.');
  }
});

const createSubjectSchema = z.object({
  name: z.string().trim().min(2).max(80),
  category: z.string().trim().min(2).max(60),
  difficulty: z.enum(['Beginner', 'Intermediate', 'Advanced']).default('Intermediate'),
  description: z.string().trim().min(10).max(400),
});

app.post('/api/admin/subjects', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const data = createSubjectSchema.parse(req.body);
    const slug = `${data.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${Date.now().toString(36).slice(-4)}`;
    const [created] = await db
      .insert(subjects)
      .values({
        slug,
        name: data.name,
        category: data.category,
        difficulty: data.difficulty,
        description: data.description,
        accentHex: '#00E5FF',
      })
      .returning();
    res.status(201).json({ subject: created });
  } catch (error) {
    handleError(res, error, 'Failed to create subject.');
  }
});

app.delete('/api/admin/subjects/:id', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const id = parseIntId(String(req.params['id'] ?? ''));
    if (!id) {
      res.status(400).json({ error: 'Invalid subject ID.' });
      return;
    }
    await db.delete(subjects).where(eq(subjects.id, id));
    res.json({ ok: true });
  } catch (error) {
    handleError(res, error, 'Failed to delete subject.');
  }
});

app.delete('/api/admin/assessments/:id', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const id = parseIntId(String(req.params['id'] ?? ''));
    if (!id) {
      res.status(400).json({ error: 'Invalid assessment ID.' });
      return;
    }
    await db.delete(assessments).where(eq(assessments.id, id));
    res.json({ ok: true });
  } catch (error) {
    handleError(res, error, 'Failed to delete assessment.');
  }
});

app.all('/api/*', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

app.use((err: Error, req: Request, res: Response, next: NextFunction) => {
  if (res.headersSent) {
    next(err);
    return;
  }
  if (req.path.startsWith('/api/')) {
    console.error('[API MIDDLEWARE ERROR]', err);
    res.status(400).json({ error: err.message || 'Invalid API request.' });
    return;
  }
  next(err);
});

// ---------------------------------------------------------------------------
// Frontend Serving (Vite dev middleware or production dist)
// ---------------------------------------------------------------------------

async function startServer() {
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (req, res) => {
        if (req.path.startsWith('/api/')) {
          res.status(404).json({ error: 'API endpoint not found.' });
          return;
        }
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`STARK SOLUTIONS server running on http://0.0.0.0:${PORT}`);
  });
}

if (!process.env['VERCEL']) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}

export default app;

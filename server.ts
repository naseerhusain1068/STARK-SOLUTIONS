import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import multer from 'multer';
import { z } from 'zod';
import {
  getMemoryStore,
  nextId,
  recomputeRecommendationsForUser,
  type StudyMaterialRow,
} from './src/lib/memory-store.ts';
import {
  getWorkspaceUser,
  requireAuth,
  requireRole,
  updateWorkspaceUser,
} from './src/middleware/auth.ts';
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

function getActiveUser() {
  const store = getMemoryStore();
  const profile = getWorkspaceUser();
  let row = store.users.find((u) => u.id === 1);
  if (!row) {
    row = { ...profile, id: 1 };
    store.users.unshift(row);
  } else {
    row.displayName = profile.displayName;
    row.bio = profile.bio;
    row.dailyGoalMinutes = profile.dailyGoalMinutes;
    row.updatedAt = profile.updatedAt;
  }
  return row;
}

// ---------------------------------------------------------------------------
// Public endpoints
// ---------------------------------------------------------------------------

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.get('/api/public/catalog', (_req, res) => {
  const store = getMemoryStore();
  const enriched = store.subjects.map((s) => ({
    id: s.id,
    slug: s.slug,
    name: s.name,
    category: s.category,
    difficulty: s.difficulty,
    description: s.description,
    imageUrl: s.imageUrl,
    accentHex: s.accentHex,
    topicsCount: store.topics.filter((t) => t.subjectId === s.id).length,
    coursesCount: store.courses.filter((c) => c.subjectId === s.id).length,
  }));

  res.json({
    subjects: enriched,
    stats: {
      subjects: store.subjects.length,
      topics: store.topics.length,
      courses: store.courses.length,
      assessments: store.assessments.length,
    },
  });
});

const contactSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(180),
  message: z.string().trim().min(10).max(2000),
});

app.post('/api/contact', (req, res) => {
  try {
    const data = contactSchema.parse(req.body);
    const store = getMemoryStore();
    store.inquiries.unshift({
      id: nextId(store, 'inquiries'),
      name: data.name,
      email: data.email,
      message: data.message,
      createdAt: new Date(),
    });
    res.status(201).json({ message: 'Your inquiry has been received. Our team will respond shortly.' });
  } catch (error) {
    handleError(res, error, 'Failed to submit inquiry.');
  }
});

// ---------------------------------------------------------------------------
// Workspace Profile
// ---------------------------------------------------------------------------

app.get('/api/me', (_req, res) => {
  res.json({ user: getActiveUser() });
});

const updateProfileSchema = z.object({
  displayName: z.string().trim().min(2).max(80).optional(),
  bio: z.string().trim().max(400).optional(),
  dailyGoalMinutes: z.number().int().min(10).max(480).optional(),
});

app.patch('/api/me', (req, res) => {
  try {
    const data = updateProfileSchema.parse(req.body);
    updateWorkspaceUser({
      displayName: data.displayName,
      bio: data.bio,
      dailyGoalMinutes: data.dailyGoalMinutes,
    });
    res.json({ user: getActiveUser() });
  } catch (error) {
    handleError(res, error, 'Failed to update profile.');
  }
});

// ---------------------------------------------------------------------------
// Student Dashboard & Recommendations
// ---------------------------------------------------------------------------

app.get('/api/dashboard', requireAuth, (_req, res) => {
  const store = getMemoryStore();
  const user = getActiveUser();

  const progressRows = store.progress.filter((p) => p.userId === user.id);
  const attemptRows = store.attempts
    .filter((a) => a.userId === user.id)
    .sort((a, b) => b.completedAt.getTime() - a.completedAt.getTime());

  let recRows = store.recommendations.filter((r) => r.userId === user.id && r.status === 'active');
  if (recRows.length === 0) {
    recomputeRecommendationsForUser(store, user.id);
    recRows = store.recommendations.filter((r) => r.userId === user.id && r.status === 'active');
  }

  const completedTopics = progressRows.filter((p) => p.status === 'completed').length;
  const avgScore =
    attemptRows.length > 0
      ? Math.round(attemptRows.reduce((s, a) => s + a.scorePercent, 0) / attemptRows.length)
      : 0;

  const subjectPerformance = store.subjects.map((subj) => {
    const subjTopicIds = new Set(store.topics.filter((t) => t.subjectId === subj.id).map((t) => t.id));
    const completedInSubj = progressRows.filter(
      (p) => subjTopicIds.has(p.topicId) && p.status === 'completed',
    ).length;
    const subjAssessmentIds = new Set(
      store.assessments.filter((a) => a.subjectId === subj.id).map((a) => a.id),
    );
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
      .map((a) => store.assessments.find((x) => x.id === a.assessmentId)?.subjectId)
      .filter((x): x is number => typeof x === 'number'),
  ]);

  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const todayMinutes = progressRows
    .filter((p) => p.lastAccessedAt >= todayStart)
    .reduce((sum, p) => sum + p.timeSpentMinutes, 0);

  const recentAttempts = attemptRows.slice(0, 6).map((a) => {
    const meta = store.assessments.find((x) => x.id === a.assessmentId);
    const subj = meta ? store.subjects.find((s) => s.id === meta.subjectId) : undefined;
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
        const meta = store.assessments.find((x) => x.id === a.assessmentId);
        const subj = meta ? store.subjects.find((s) => s.id === meta.subjectId) : undefined;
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
      coursesEnrolled: Math.max(
        enrolledSubjectIds.size,
        Math.min(store.courses.length, completedTopics > 0 ? 1 : 0),
      ),
      totalCoursesAvailable: store.courses.length,
      topicsCompleted: completedTopics,
      totalTopics: store.topics.length,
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
});

app.post('/api/recommendations/:id/status', requireAuth, (req, res) => {
  try {
    const id = parseIntId(String(req.params['id'] ?? ''));
    if (!id) {
      res.status(400).json({ error: 'Invalid recommendation ID.' });
      return;
    }
    const { status } = z
      .object({ status: z.enum(['active', 'completed', 'dismissed']) })
      .parse(req.body);
    const store = getMemoryStore();
    const rec = store.recommendations.find((r) => r.id === id);
    if (!rec) {
      res.status(404).json({ error: 'Recommendation not found.' });
      return;
    }
    rec.status = status;
    res.json({ recommendation: rec });
  } catch (error) {
    handleError(res, error, 'Failed to update recommendation.');
  }
});

// ---------------------------------------------------------------------------
// Curriculum & Learning Hub
// ---------------------------------------------------------------------------

app.get('/api/curriculum', requireAuth, (_req, res) => {
  const store = getMemoryStore();
  const user = getActiveUser();
  const progressMap = new Map(
    store.progress.filter((p) => p.userId === user.id).map((p) => [p.topicId, p]),
  );

  const structured = store.subjects.map((s) => ({
    ...s,
    courses: store.courses.filter((c) => c.subjectId === s.id),
    topics: store.topics
      .filter((t) => t.subjectId === s.id)
      .sort((a, b) => a.orderIndex - b.orderIndex)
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
});

const topicProgressSchema = z.object({
  topicId: z.number().int().positive(),
  status: z.enum(['not_started', 'in_progress', 'completed']),
  minutesAdded: z.number().int().min(0).max(240).default(15),
});

app.post('/api/progress/topic', requireAuth, (req, res) => {
  try {
    const store = getMemoryStore();
    const user = getActiveUser();
    const data = topicProgressSchema.parse(req.body);
    const topicRow = store.topics.find((t) => t.id === data.topicId);
    if (!topicRow) {
      res.status(404).json({ error: 'Topic not found.' });
      return;
    }

    const masteryScore = data.status === 'completed' ? 100 : data.status === 'in_progress' ? 50 : 0;
    let saved = store.progress.find((p) => p.userId === user.id && p.topicId === topicRow.id);
    if (saved) {
      saved.status = data.status;
      saved.masteryScore = Math.max(masteryScore, saved.masteryScore);
      saved.timeSpentMinutes += data.minutesAdded;
      saved.lastAccessedAt = new Date();
    } else {
      saved = {
        id: nextId(store, 'progress'),
        userId: user.id,
        subjectId: topicRow.subjectId,
        topicId: topicRow.id,
        status: data.status,
        masteryScore,
        timeSpentMinutes: data.minutesAdded,
        lastAccessedAt: new Date(),
      };
      store.progress.push(saved);
    }

    const completedCount = store.progress.filter(
      (p) => p.userId === user.id && p.status === 'completed',
    ).length;
    const attempts = store.attempts.filter((a) => a.userId === user.id);
    const avgScore =
      attempts.length > 0 ? attempts.reduce((s, a) => s + a.scorePercent, 0) / attempts.length : 0;

    user.totalHours = Number((user.totalHours + data.minutesAdded / 60).toFixed(2));
    user.streakDays = Math.max(1, user.streakDays);
    user.learningLevel = classifyLearningLevel(avgScore, completedCount);
    user.updatedAt = new Date();

    recomputeRecommendationsForUser(store, user.id);
    res.json({ progress: saved });
  } catch (error) {
    handleError(res, error, 'Failed to save topic progress.');
  }
});

// ---------------------------------------------------------------------------
// Assessments (Smart Assessment Center)
// ---------------------------------------------------------------------------

app.get('/api/assessments', requireAuth, (_req, res) => {
  const store = getMemoryStore();
  const user = getActiveUser();
  const attempts = store.attempts
    .filter((a) => a.userId === user.id)
    .sort((a, b) => b.completedAt.getTime() - a.completedAt.getTime());

  const payload = store.assessments
    .slice()
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .map((a) => {
      const subj = store.subjects.find((s) => s.id === a.subjectId);
      const userAttempts = attempts.filter((att) => att.assessmentId === a.id);
      return {
        ...a,
        subjectName: subj?.name ?? 'General',
        attemptsCount: userAttempts.length,
        bestScore:
          userAttempts.length > 0
            ? Math.round(Math.max(...userAttempts.map((x) => x.scorePercent)))
            : null,
        lastScore: userAttempts[0] ? Math.round(userAttempts[0].scorePercent) : null,
      };
    });

  res.json({ assessments: payload });
});

app.get('/api/assessments/:id', requireAuth, (req, res) => {
  const id = parseIntId(String(req.params['id'] ?? ''));
  if (!id) {
    res.status(400).json({ error: 'Invalid assessment ID.' });
    return;
  }
  const store = getMemoryStore();
  const assessment = store.assessments.find((a) => a.id === id);
  if (!assessment) {
    res.status(404).json({ error: 'Assessment not found.' });
    return;
  }
  const subject = store.subjects.find((s) => s.id === assessment.subjectId);
  const safeQuestions = store.questions
    .filter((q) => q.assessmentId === assessment.id)
    .sort((a, b) => a.orderIndex - b.orderIndex)
    .map((q) => ({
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
});

const generateAssessmentSchema = z.object({
  subjectId: z.number().int().positive(),
  topicTitle: z.string().trim().min(2).max(120),
  difficulty: z.enum(['Beginner', 'Intermediate', 'Advanced']),
  questionCount: z.number().int().min(3).max(10).default(5),
});

app.post('/api/assessments/generate', requireAuth, async (req, res) => {
  try {
    const data = generateAssessmentSchema.parse(req.body);
    const store = getMemoryStore();
    const user = getActiveUser();
    const subject = store.subjects.find((s) => s.id === data.subjectId);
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

    const createdAssessment = {
      id: nextId(store, 'assessments'),
      title: `${data.topicTitle} (${data.difficulty})`,
      description: `AI-generated adaptive assessment covering ${data.topicTitle} in ${subject.name}.`,
      subjectId: subject.id,
      topicId: null,
      difficulty: data.difficulty,
      durationMinutes: Math.max(8, generated.length * 2),
      totalQuestions: generated.length,
      createdByUserId: user.id,
      isAiGenerated: true,
      createdAt: new Date(),
    };
    store.assessments.push(createdAssessment);

    const savedQuestions = generated.map((q, i) => {
      const inserted = {
        id: nextId(store, 'questions'),
        assessmentId: createdAssessment.id,
        topicId: null,
        questionText: q.questionText,
        options: q.options,
        correctIndex: q.correctIndex,
        explanation: q.explanation,
        difficulty: q.difficulty,
        orderIndex: i + 1,
      };
      store.questions.push(inserted);
      return {
        id: inserted.id,
        questionText: inserted.questionText,
        options: inserted.options,
        difficulty: inserted.difficulty,
        orderIndex: inserted.orderIndex,
      };
    });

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

app.post('/api/assessments/:id/submit', requireAuth, (req, res) => {
  try {
    const id = parseIntId(String(req.params['id'] ?? ''));
    if (!id) {
      res.status(400).json({ error: 'Invalid assessment ID.' });
      return;
    }
    const payload = submitAssessmentSchema.parse(req.body);
    const store = getMemoryStore();
    const user = getActiveUser();

    const assessment = store.assessments.find((a) => a.id === id);
    if (!assessment) {
      res.status(404).json({ error: 'Assessment not found.' });
      return;
    }

    const qRows = store.questions
      .filter((q) => q.assessmentId === assessment.id)
      .sort((a, b) => a.orderIndex - b.orderIndex);
    const topicMap = new Map(store.topics.map((t) => [t.id, t.title]));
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

    const attempt = {
      id: nextId(store, 'attempts'),
      assessmentId: assessment.id,
      userId: user.id,
      scorePercent,
      correctCount,
      totalCount,
      difficultyAchieved: adaptiveDiff,
      durationSec: payload.durationSec,
      weakTopics,
      completedAt: new Date(),
    };
    store.attempts.push(attempt);

    for (const item of breakdown) {
      store.answers.push({
        id: nextId(store, 'answers'),
        assessmentId: assessment.id,
        attemptId: attempt.id,
        userId: user.id,
        questionId: item.questionId,
        selectedIndex: item.selectedIndex,
        isCorrect: item.isCorrect,
        timeSpentSec: item.timeSpentSec,
      });
    }

    const allAttempts = store.attempts.filter((a) => a.userId === user.id);
    const avgScore = allAttempts.reduce((s, a) => s + a.scorePercent, 0) / allAttempts.length;
    const completedTopicsCount = store.progress.filter(
      (p) => p.userId === user.id && p.status === 'completed',
    ).length;

    user.totalHours = Number((user.totalHours + Math.max(0.1, payload.durationSec / 3600)).toFixed(2));
    user.streakDays = Math.max(1, user.streakDays);
    user.learningLevel = classifyLearningLevel(avgScore, completedTopicsCount);
    user.updatedAt = new Date();

    recomputeRecommendationsForUser(store, user.id);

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

app.get('/api/analytics', requireAuth, (_req, res) => {
  const store = getMemoryStore();
  const user = getActiveUser();

  const attempts = store.attempts
    .filter((a) => a.userId === user.id)
    .sort((a, b) => a.completedAt.getTime() - b.completedAt.getTime());
  const progressRows = store.progress.filter((p) => p.userId === user.id);
  const answerRows = store.answers.filter((a) => a.userId === user.id);

  const accuracyPercent =
    answerRows.length > 0
      ? Math.round((answerRows.filter((a) => a.isCorrect).length / answerRows.length) * 100)
      : 0;

  const subjectStats = store.subjects.map((s) => {
    const aIds = new Set(store.assessments.filter((a) => a.subjectId === s.id).map((a) => a.id));
    const sAtt = attempts.filter((a) => aIds.has(a.assessmentId));
    const avg =
      sAtt.length > 0
        ? Math.round(sAtt.reduce((sum, x) => sum + x.scorePercent, 0) / sAtt.length)
        : 0;
    const tIds = new Set(store.topics.filter((t) => t.subjectId === s.id).map((t) => t.id));
    const done = progressRows.filter((p) => tIds.has(p.topicId) && p.status === 'completed').length;
    return {
      subject: s.name,
      averageScore: avg,
      attempts: sAtt.length,
      topicMastery: tIds.size > 0 ? Math.round((done / tIds.size) * 100) : 0,
    };
  });

  const weeklyMap = new Map<string, { label: string; scores: number[]; minutes: number }>();
  const dayFormatter = new Intl.DateTimeFormat('en-US', { weekday: 'short' });
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    weeklyMap.set(d.toISOString().slice(0, 10), {
      label: dayFormatter.format(d),
      scores: [],
      minutes: 0,
    });
  }
  for (const att of attempts) {
    const key = att.completedAt.toISOString().slice(0, 10);
    if (weeklyMap.has(key)) {
      weeklyMap.get(key)!.scores.push(att.scorePercent);
      weeklyMap.get(key)!.minutes += Math.round(att.durationSec / 60);
    }
  }
  for (const lp of progressRows) {
    const key = lp.lastAccessedAt.toISOString().slice(0, 10);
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

  const monthFormatter = new Intl.DateTimeFormat('en-US', { month: 'short' });
  const monthlyBuckets = new Map<string, { label: string; scores: number[] }>();
  for (let i = 5; i >= 0; i--) {
    const d = new Date();
    d.setMonth(d.getMonth() - i);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    monthlyBuckets.set(key, { label: monthFormatter.format(d), scores: [] });
  }
  for (const att of attempts) {
    const key = `${att.completedAt.getFullYear()}-${String(att.completedAt.getMonth() + 1).padStart(2, '0')}`;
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
      const meta = store.assessments.find((x) => x.id === a.assessmentId);
      const subj = meta ? store.subjects.find((s) => s.id === meta.subjectId) : undefined;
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
});

// ---------------------------------------------------------------------------
// STARK AI Tutor
// ---------------------------------------------------------------------------

app.get('/api/tutor/messages', requireAuth, (_req, res) => {
  const store = getMemoryStore();
  const user = getActiveUser();
  const messages = store.tutorMessages
    .filter((m) => m.userId === user.id)
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  res.json({ messages });
});

const tutorChatSchema = z.object({
  message: z.string().trim().min(1).max(3000),
  topicContext: z.string().trim().max(120).optional(),
});

app.post('/api/tutor/chat', requireAuth, async (req, res) => {
  try {
    const store = getMemoryStore();
    const user = getActiveUser();
    const data = tutorChatSchema.parse(req.body);

    const history = store.tutorMessages
      .filter((m) => m.userId === user.id)
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());

    const recentAttempts = store.attempts
      .filter((a) => a.userId === user.id)
      .sort((a, b) => b.completedAt.getTime() - a.completedAt.getTime())
      .slice(0, 5);

    const weakTopics = Array.from(
      new Set(recentAttempts.flatMap((a) => a.weakTopics)),
    ).slice(0, 5);

    const replyText = await generateTutorReply({
      prompt: data.message,
      topicContext: data.topicContext ?? 'General',
      history: history.map((h) => ({ role: h.role, content: h.content })),
      studentLevel: user.learningLevel,
      weakTopics,
    });

    const savedUser = {
      id: nextId(store, 'tutorMessages'),
      userId: user.id,
      role: 'user' as const,
      content: data.message,
      topicContext: data.topicContext ?? 'General',
      createdAt: new Date(),
    };
    const savedAssistant = {
      id: nextId(store, 'tutorMessages'),
      userId: user.id,
      role: 'assistant' as const,
      content: replyText,
      topicContext: data.topicContext ?? 'General',
      createdAt: new Date(),
    };
    store.tutorMessages.push(savedUser, savedAssistant);

    res.json({ userMessage: savedUser, assistantMessage: savedAssistant });
  } catch (error) {
    handleError(res, error, 'STARK AI could not process your message right now.');
  }
});

app.delete('/api/tutor/messages', requireAuth, (_req, res) => {
  const store = getMemoryStore();
  const user = getActiveUser();
  store.tutorMessages = store.tutorMessages.filter((m) => m.userId !== user.id);
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// Study Materials & PDF Upload / AI Analysis
// ---------------------------------------------------------------------------

app.get('/api/materials', requireAuth, (_req, res) => {
  const store = getMemoryStore();
  const enriched = store.materials
    .slice()
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .map((m) => ({
      ...m,
      subjectName: store.subjects.find((s) => s.id === m.subjectId)?.name ?? 'General',
    }));
  res.json({ materials: enriched });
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
  async (req, res) => {
    try {
      const store = getMemoryStore();
      const user = getActiveUser();
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'Please select a PDF, TXT, or Markdown file to upload.' });
        return;
      }

      const title = String(req.body?.title ?? file.originalname.replace(/\.[^.]+$/, ''))
        .trim()
        .slice(0, 140);
      const rawSubjectId = req.body?.subjectId ? parseIntId(String(req.body.subjectId)) : null;

      const base64Data = file.buffer.toString('base64');
      const analysis = await analyzeDocumentWithAI({
        base64Data,
        mimeType: file.mimetype || 'application/pdf',
        fileName: file.originalname,
      });

      const wordCount = analysis.extractedText.split(/\s+/).filter(Boolean).length;
      const saved: StudyMaterialRow = {
        id: nextId(store, 'materials'),
        userId: user.id,
        subjectId: rawSubjectId,
        title: title || file.originalname,
        fileName: path.basename(file.originalname),
        mimeType: file.mimetype || 'application/pdf',
        extractedText: analysis.extractedText,
        summary: analysis.summary,
        wordCount,
        isShared: true,
        createdAt: new Date(),
      };
      store.materials.push(saved);

      res.status(201).json({ material: saved });
    } catch (error) {
      handleError(res, error, 'Document analysis failed.');
    }
  },
);

app.post('/api/materials/:id/ask', requireAuth, async (req, res) => {
  try {
    const id = parseIntId(String(req.params['id'] ?? ''));
    if (!id) {
      res.status(400).json({ error: 'Invalid material ID.' });
      return;
    }
    const { question } = z.object({ question: z.string().trim().min(2).max(1000) }).parse(req.body);
    const mat = getMemoryStore().materials.find((m) => m.id === id);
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

app.post('/api/materials/:id/summarize', requireAuth, async (req, res) => {
  try {
    const id = parseIntId(String(req.params['id'] ?? ''));
    if (!id) {
      res.status(400).json({ error: 'Invalid material ID.' });
      return;
    }
    const mat = getMemoryStore().materials.find((m) => m.id === id);
    if (!mat) {
      res.status(404).json({ error: 'Study material not found.' });
      return;
    }
    const summary = await summarizeNotes({
      title: mat.title,
      notes: mat.extractedText || mat.summary,
    });
    mat.summary = summary;
    res.json({ summary });
  } catch (error) {
    handleError(res, error, 'Unable to summarize notes.');
  }
});

app.post('/api/materials/:id/quiz', requireAuth, async (req, res) => {
  try {
    const id = parseIntId(String(req.params['id'] ?? ''));
    if (!id) {
      res.status(400).json({ error: 'Invalid material ID.' });
      return;
    }
    const store = getMemoryStore();
    const user = getActiveUser();
    const mat = store.materials.find((m) => m.id === id);
    if (!mat) {
      res.status(404).json({ error: 'Study material not found.' });
      return;
    }

    const subjectId = mat.subjectId ?? store.subjects[0]?.id;
    if (!subjectId) {
      res.status(400).json({ error: 'No subjects available to link this quiz.' });
      return;
    }
    const subj = store.subjects.find((s) => s.id === subjectId);

    const generated = await generateQuizQuestions({
      subject: subj?.name ?? 'General',
      topic: mat.title,
      difficulty: 'Intermediate',
      count: 5,
      contextText: mat.extractedText || mat.summary,
    });

    const createdAssessment = {
      id: nextId(store, 'assessments'),
      title: `Practice Quiz: ${mat.title}`,
      description: `Generated directly from uploaded notes (${mat.fileName}).`,
      subjectId,
      topicId: null,
      difficulty: 'Intermediate',
      durationMinutes: 10,
      totalQuestions: generated.length,
      createdByUserId: user.id,
      isAiGenerated: true,
      createdAt: new Date(),
    };
    store.assessments.push(createdAssessment);

    for (let i = 0; i < generated.length; i++) {
      const q = generated[i];
      store.questions.push({
        id: nextId(store, 'questions'),
        assessmentId: createdAssessment.id,
        topicId: null,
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
// Teacher Desk
// ---------------------------------------------------------------------------

app.get('/api/teacher/overview', requireAuth, requireRole('teacher', 'admin'), (_req, res) => {
  const store = getMemoryStore();
  const students = store.users.filter((u) => u.role === 'student');

  const studentSummaries = students.map((st) => {
    const stAttempts = store.attempts.filter((a) => a.userId === st.id);
    const avg =
      stAttempts.length > 0
        ? Math.round(stAttempts.reduce((sum, a) => sum + a.scorePercent, 0) / stAttempts.length)
        : null;
    const doneTopics = store.progress.filter(
      (p) => p.userId === st.id && p.status === 'completed',
    ).length;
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

  const enrichedClasses = store.classes
    .slice()
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .map((c) => ({
      ...c,
      subjectName: store.subjects.find((s) => s.id === c.subjectId)?.name ?? 'General',
      studentCount: 0,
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
      totalClasses: store.classes.length,
      classAverage,
      strugglingCount: struggling.length,
    },
    classes: enrichedClasses,
    students: studentSummaries,
    strugglingStudents: struggling,
    subjects: store.subjects,
  });
});

const createClassSchema = z.object({
  name: z.string().trim().min(2).max(100),
  subjectId: z.number().int().positive(),
  description: z.string().trim().max(300).default(''),
});

app.post('/api/teacher/classes', requireAuth, requireRole('teacher', 'admin'), (req, res) => {
  try {
    const data = createClassSchema.parse(req.body);
    const store = getMemoryStore();
    const user = getActiveUser();
    const created = {
      id: nextId(store, 'classes'),
      name: data.name,
      subjectId: data.subjectId,
      teacherUserId: user.id,
      joinCode: `ST-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      description: data.description,
      createdAt: new Date(),
    };
    store.classes.push(created);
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

app.post('/api/teacher/assessments', requireAuth, requireRole('teacher', 'admin'), (req, res) => {
  try {
    const data = createAssessmentSchema.parse(req.body);
    const store = getMemoryStore();
    const user = getActiveUser();
    const created = {
      id: nextId(store, 'assessments'),
      title: data.title,
      description: data.description,
      subjectId: data.subjectId,
      topicId: null,
      difficulty: data.difficulty,
      durationMinutes: data.durationMinutes,
      totalQuestions: data.questions.length,
      createdByUserId: user.id,
      isAiGenerated: false,
      createdAt: new Date(),
    };
    store.assessments.push(created);

    for (let i = 0; i < data.questions.length; i++) {
      const q = data.questions[i];
      store.questions.push({
        id: nextId(store, 'questions'),
        assessmentId: created.id,
        topicId: null,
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
// Admin Console
// ---------------------------------------------------------------------------

app.get('/api/admin/overview', requireAuth, requireRole('admin'), (_req, res) => {
  const store = getMemoryStore();
  res.json({
    stats: {
      totalUsers: store.users.length,
      students: store.users.filter((u) => u.role === 'student').length,
      teachers: store.users.filter((u) => u.role === 'teacher').length,
      admins: store.users.filter((u) => u.role === 'admin').length,
      subjects: store.subjects.length,
      assessments: store.assessments.length,
      attempts: store.attempts.length,
      materials: store.materials.length,
    },
    users: store.users,
    subjects: store.subjects,
    assessments: store.assessments
      .slice()
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .map((a) => ({
        ...a,
        subjectName: store.subjects.find((s) => s.id === a.subjectId)?.name ?? 'General',
      })),
    inquiries: store.inquiries.slice(0, 20),
  });
});

app.patch('/api/admin/users/:id/role', requireAuth, requireRole('admin'), (req, res) => {
  try {
    const id = parseIntId(String(req.params['id'] ?? ''));
    if (!id) {
      res.status(400).json({ error: 'Invalid user ID.' });
      return;
    }
    const { role } = z.object({ role: z.enum(['student', 'teacher', 'admin']) }).parse(req.body);
    const user = getMemoryStore().users.find((u) => u.id === id);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    user.role = role;
    user.updatedAt = new Date();
    res.json({ user });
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

app.post('/api/admin/subjects', requireAuth, requireRole('admin'), (req, res) => {
  try {
    const data = createSubjectSchema.parse(req.body);
    const store = getMemoryStore();
    const slug = `${data.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')}-${Date.now().toString(36).slice(-4)}`;
    const created = {
      id: nextId(store, 'subjects'),
      slug,
      name: data.name,
      category: data.category,
      difficulty: data.difficulty,
      description: data.description,
      imageUrl: '',
      accentHex: '#00E5FF',
      createdAt: new Date(),
    };
    store.subjects.push(created);
    res.status(201).json({ subject: created });
  } catch (error) {
    handleError(res, error, 'Failed to create subject.');
  }
});

app.delete('/api/admin/subjects/:id', requireAuth, requireRole('admin'), (req, res) => {
  const id = parseIntId(String(req.params['id'] ?? ''));
  if (!id) {
    res.status(400).json({ error: 'Invalid subject ID.' });
    return;
  }
  const store = getMemoryStore();
  store.subjects = store.subjects.filter((s) => s.id !== id);
  store.topics = store.topics.filter((t) => t.subjectId !== id);
  store.courses = store.courses.filter((c) => c.subjectId !== id);
  res.json({ ok: true });
});

app.delete('/api/admin/assessments/:id', requireAuth, requireRole('admin'), (req, res) => {
  const id = parseIntId(String(req.params['id'] ?? ''));
  if (!id) {
    res.status(400).json({ error: 'Invalid assessment ID.' });
    return;
  }
  const store = getMemoryStore();
  store.assessments = store.assessments.filter((a) => a.id !== id);
  store.questions = store.questions.filter((q) => q.assessmentId !== id);
  res.json({ ok: true });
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

import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  jsonb,
  pgTable,
  real,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name').notNull().default('Learner'),
  passwordHash: text('password_hash'),
  authProvider: text('auth_provider').notNull().default('database'), // 'database' | 'firebase' | 'guest'
  role: text('role').notNull().default('student'), // 'student' | 'teacher' | 'admin'
  learningLevel: text('learning_level').notNull().default('Intermediate'),
  dailyGoalMinutes: integer('daily_goal_minutes').notNull().default(60),
  streakDays: integer('streak_days').notNull().default(0),
  totalHours: real('total_hours').notNull().default(0),
  bio: text('bio').notNull().default(''),
  avatarUrl: text('avatar_url').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const userSessions = pgTable('user_sessions', {
  id: serial('id').primaryKey(),
  tokenHash: text('token_hash').notNull().unique(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const subjects = pgTable('subjects', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').notNull(),
  category: text('category').notNull(),
  difficulty: text('difficulty').notNull().default('Intermediate'),
  imageUrl: text('image_url').notNull().default(''),
  accentHex: text('accent_hex').notNull().default('#00E5FF'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const topics = pgTable('topics', {
  id: serial('id').primaryKey(),
  subjectId: integer('subject_id')
    .references(() => subjects.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  description: text('description').notNull(),
  orderIndex: integer('order_index').notNull().default(1),
  difficulty: text('difficulty').notNull().default('Beginner'), // 'Beginner' | 'Intermediate' | 'Advanced'
  estimatedMinutes: integer('estimated_minutes').notNull().default(30),
  content: text('content').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const courses = pgTable('courses', {
  id: serial('id').primaryKey(),
  subjectId: integer('subject_id')
    .references(() => subjects.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  description: text('description').notNull(),
  level: text('level').notNull().default('Beginner'),
  durationHours: real('duration_hours').notNull().default(8),
  modulesCount: integer('modules_count').notNull().default(6),
  createdByUserId: integer('created_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const teacherClasses = pgTable('teacher_classes', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  subjectId: integer('subject_id')
    .references(() => subjects.id, { onDelete: 'cascade' })
    .notNull(),
  teacherUserId: integer('teacher_user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  joinCode: text('join_code').notNull().unique(),
  description: text('description').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const classEnrollments = pgTable(
  'class_enrollments',
  {
    id: serial('id').primaryKey(),
    classId: integer('class_id')
      .references(() => teacherClasses.id, { onDelete: 'cascade' })
      .notNull(),
    studentUserId: integer('student_user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    enrolledAt: timestamp('enrolled_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('class_student_unique').on(table.classId, table.studentUserId)],
);

export const assessments = pgTable('assessments', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  subjectId: integer('subject_id')
    .references(() => subjects.id, { onDelete: 'cascade' })
    .notNull(),
  topicId: integer('topic_id').references(() => topics.id, { onDelete: 'set null' }),
  difficulty: text('difficulty').notNull().default('Intermediate'),
  durationMinutes: integer('duration_minutes').notNull().default(15),
  totalQuestions: integer('total_questions').notNull().default(5),
  createdByUserId: integer('created_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  isAiGenerated: boolean('is_ai_generated').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const questions = pgTable('questions', {
  id: serial('id').primaryKey(),
  assessmentId: integer('assessment_id')
    .references(() => assessments.id, { onDelete: 'cascade' })
    .notNull(),
  topicId: integer('topic_id').references(() => topics.id, { onDelete: 'set null' }),
  questionText: text('question_text').notNull(),
  options: jsonb('options').$type<string[]>().notNull(),
  correctIndex: integer('correct_index').notNull(),
  explanation: text('explanation').notNull(),
  difficulty: text('difficulty').notNull().default('Intermediate'),
  orderIndex: integer('order_index').notNull().default(1),
});

export const assessmentAttempts = pgTable('assessment_attempts', {
  id: serial('id').primaryKey(),
  assessmentId: integer('assessment_id')
    .references(() => assessments.id, { onDelete: 'cascade' })
    .notNull(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  scorePercent: real('score_percent').notNull(),
  correctCount: integer('correct_count').notNull(),
  totalCount: integer('total_count').notNull(),
  difficultyAchieved: text('difficulty_achieved').notNull().default('Intermediate'),
  durationSec: integer('duration_sec').notNull().default(0),
  weakTopics: jsonb('weak_topics').$type<string[]>().notNull().default([]),
  completedAt: timestamp('completed_at').defaultNow().notNull(),
});

export const studentAnswers = pgTable('student_answers', {
  id: serial('id').primaryKey(),
  assessmentId: integer('assessment_id')
    .references(() => assessments.id, { onDelete: 'cascade' })
    .notNull(),
  attemptId: integer('attempt_id')
    .references(() => assessmentAttempts.id, { onDelete: 'cascade' })
    .notNull(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  questionId: integer('question_id')
    .references(() => questions.id, { onDelete: 'cascade' })
    .notNull(),
  selectedIndex: integer('selected_index').notNull(),
  isCorrect: boolean('is_correct').notNull(),
  timeSpentSec: integer('time_spent_sec').notNull().default(0),
  answeredAt: timestamp('answered_at').defaultNow().notNull(),
});

export const learningProgress = pgTable(
  'learning_progress',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    subjectId: integer('subject_id')
      .references(() => subjects.id, { onDelete: 'cascade' })
      .notNull(),
    topicId: integer('topic_id')
      .references(() => topics.id, { onDelete: 'cascade' })
      .notNull(),
    status: text('status').notNull().default('not_started'), // 'not_started' | 'in_progress' | 'completed'
    masteryScore: real('mastery_score').notNull().default(0),
    timeSpentMinutes: integer('time_spent_minutes').notNull().default(0),
    lastAccessedAt: timestamp('last_accessed_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('user_topic_progress_unique').on(table.userId, table.topicId)],
);

export const recommendations = pgTable('recommendations', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  subjectId: integer('subject_id').references(() => subjects.id, { onDelete: 'set null' }),
  topicId: integer('topic_id').references(() => topics.id, { onDelete: 'set null' }),
  title: text('title').notNull(),
  rationale: text('rationale').notNull(),
  recommendedLevel: text('recommended_level').notNull().default('Intermediate'),
  priority: text('priority').notNull().default('high'), // 'high' | 'medium' | 'low'
  actionType: text('action_type').notNull().default('lesson'), // 'lesson' | 'practice' | 'advance'
  status: text('status').notNull().default('active'), // 'active' | 'completed' | 'dismissed'
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const studyMaterials = pgTable('study_materials', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  subjectId: integer('subject_id').references(() => subjects.id, { onDelete: 'set null' }),
  title: text('title').notNull(),
  fileName: text('file_name').notNull(),
  mimeType: text('mime_type').notNull().default('application/pdf'),
  extractedText: text('extracted_text').notNull().default(''),
  summary: text('summary').notNull().default(''),
  wordCount: integer('word_count').notNull().default(0),
  isShared: boolean('is_shared').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const tutorMessages = pgTable('tutor_messages', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  role: text('role').notNull(), // 'user' | 'assistant'
  content: text('content').notNull(),
  topicContext: text('topic_context').notNull().default('General'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const contactInquiries = pgTable('contact_inquiries', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull(),
  message: text('message').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const subjectsRelations = relations(subjects, ({ many }) => ({
  topics: many(topics),
  courses: many(courses),
  assessments: many(assessments),
}));

export const topicsRelations = relations(topics, ({ one }) => ({
  subject: one(subjects, {
    fields: [topics.subjectId],
    references: [subjects.id],
  }),
}));

export const assessmentsRelations = relations(assessments, ({ one, many }) => ({
  subject: one(subjects, {
    fields: [assessments.subjectId],
    references: [subjects.id],
  }),
  topic: one(topics, {
    fields: [assessments.topicId],
    references: [topics.id],
  }),
  questions: many(questions),
  attempts: many(assessmentAttempts),
}));

export const questionsRelations = relations(questions, ({ one }) => ({
  assessment: one(assessments, {
    fields: [questions.assessmentId],
    references: [assessments.id],
  }),
}));

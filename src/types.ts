export type AppView =
  | 'dashboard'
  | 'tutor'
  | 'assessments'
  | 'analytics'
  | 'hub'
  | 'teacher'
  | 'admin';

export interface UserProfile {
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
}

export interface PredictionData {
  predictedNextScore: number;
  slopePerAttempt: number;
  rSquared: number;
  consistencyScore: number;
  trendLabel: 'Improving' | 'Steady' | 'Needs Attention' | 'Insufficient Data';
  confidenceBand: [number, number];
}

export interface RecommendationItem {
  id: number;
  subjectId: number | null;
  topicId: number | null;
  title: string;
  rationale: string;
  recommendedLevel: string;
  priority: string;
  actionType: string;
  status: string;
}

export interface DashboardPayload {
  user: UserProfile;
  kpis: {
    totalHours: number;
    coursesEnrolled: number;
    totalCoursesAvailable: number;
    topicsCompleted: number;
    totalTopics: number;
    avgScore: number;
    assessmentsTaken: number;
    learningLevel: string;
    streakDays: number;
    dailyGoalMinutes: number;
    todayMinutes: number;
  };
  subjectPerformance: Array<{
    id: number;
    name: string;
    avgScore: number;
    attemptsCount: number;
    completedTopics: number;
    totalTopics: number;
  }>;
  recentAttempts: Array<{
    id: number;
    assessmentId: number;
    title: string;
    subjectName: string;
    scorePercent: number;
    correctCount: number;
    totalCount: number;
    difficultyAchieved: string;
    completedAt: string;
  }>;
  recommendations: RecommendationItem[];
  prediction: PredictionData;
}

export interface TopicItem {
  id: number;
  subjectId: number;
  title: string;
  description: string;
  orderIndex: number;
  difficulty: string;
  estimatedMinutes: number;
  content: string;
  progress: {
    status: 'not_started' | 'in_progress' | 'completed';
    masteryScore: number;
    timeSpentMinutes: number;
  };
}

export interface CourseItem {
  id: number;
  subjectId: number;
  title: string;
  description: string;
  level: string;
  durationHours: number;
  modulesCount: number;
}

export interface SubjectFull {
  id: number;
  slug: string;
  name: string;
  description: string;
  category: string;
  difficulty: string;
  imageUrl: string;
  accentHex: string;
  courses: CourseItem[];
  topics: TopicItem[];
}

export interface AssessmentSummary {
  id: number;
  title: string;
  description: string;
  subjectId: number;
  subjectName: string;
  difficulty: string;
  durationMinutes: number;
  totalQuestions: number;
  isAiGenerated: boolean;
  attemptsCount: number;
  bestScore: number | null;
  lastScore: number | null;
}

export interface ActiveQuestion {
  id: number;
  questionText: string;
  options: string[];
  difficulty: string;
  orderIndex: number;
}

export interface GradedQuestionResult {
  questionId: number;
  questionText: string;
  options: string[];
  selectedIndex: number;
  correctIndex: number;
  isCorrect: boolean;
  explanation: string;
  difficulty: string;
  timeSpentSec: number;
}

export interface StudyMaterialItem {
  id: number;
  subjectId: number | null;
  subjectName: string;
  title: string;
  fileName: string;
  mimeType: string;
  extractedText: string;
  summary: string;
  wordCount: number;
  isShared: boolean;
  createdAt: string;
}

export interface TutorMessageItem {
  id: number;
  role: 'user' | 'assistant';
  content: string;
  topicContext: string;
  createdAt: string;
}

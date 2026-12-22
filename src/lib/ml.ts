export interface PerformancePoint {
  scorePercent: number;
  completedAt: Date;
  durationSec: number;
  subjectName: string;
  difficulty: string;
}

export interface RegressionPrediction {
  predictedNextScore: number;
  slopePerAttempt: number;
  rSquared: number;
  consistencyScore: number;
  trendLabel: 'Improving' | 'Steady' | 'Needs Attention' | 'Insufficient Data';
  confidenceBand: [number, number];
}

export function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

export function computePerformancePrediction(attempts: PerformancePoint[]): RegressionPrediction {
  if (attempts.length === 0) {
    return {
      predictedNextScore: 0,
      slopePerAttempt: 0,
      rSquared: 0,
      consistencyScore: 0,
      trendLabel: 'Insufficient Data',
      confidenceBand: [0, 0],
    };
  }

  const scores = attempts.map((a) => clamp(a.scorePercent, 0, 100));
  const n = scores.length;

  const mean = scores.reduce((sum, s) => sum + s, 0) / n;
  const variance = scores.reduce((sum, s) => sum + (s - mean) ** 2, 0) / n;
  const stdDev = Math.sqrt(variance);
  const consistencyScore = Math.round(clamp(100 - stdDev * 1.4, 10, 100));

  if (n === 1) {
    const score = Math.round(scores[0]);
    return {
      predictedNextScore: score,
      slopePerAttempt: 0,
      rSquared: 0,
      consistencyScore: 70,
      trendLabel: 'Steady',
      confidenceBand: [Math.round(clamp(score - 12, 0, 100)), Math.round(clamp(score + 12, 0, 100))],
    };
  }

  // Ordinary Least Squares regression weighted gently toward recent attempts
  const weights = scores.map((_, idx) => 0.7 + (idx / Math.max(1, n - 1)) * 0.8);
  const wSum = weights.reduce((a, b) => a + b, 0);
  const xBar = weights.reduce((sum, w, i) => sum + w * i, 0) / wSum;
  const yBar = weights.reduce((sum, w, i) => sum + w * scores[i], 0) / wSum;

  let covXY = 0;
  let varX = 0;
  for (let i = 0; i < n; i++) {
    const dx = i - xBar;
    const dy = scores[i] - yBar;
    covXY += weights[i] * dx * dy;
    varX += weights[i] * dx * dx;
  }

  const slope = varX > 0 ? covXY / varX : 0;
  const intercept = yBar - slope * xBar;

  let ssRes = 0;
  let ssTot = 0;
  for (let i = 0; i < n; i++) {
    const yHat = intercept + slope * i;
    ssRes += (scores[i] - yHat) ** 2;
    ssTot += (scores[i] - mean) ** 2;
  }
  const rSquared = ssTot > 0 ? clamp(1 - ssRes / ssTot, 0, 1) : 1;

  const rawNext = intercept + slope * n;
  const predictedNextScore = Math.round(clamp(rawNext, 0, 100));
  const margin = Math.round(clamp(stdDev * 0.9 + 4, 4, 18));

  let trendLabel: RegressionPrediction['trendLabel'] = 'Steady';
  if (slope >= 2.2) trendLabel = 'Improving';
  else if (slope <= -2.2) trendLabel = 'Needs Attention';

  return {
    predictedNextScore,
    slopePerAttempt: Number(slope.toFixed(2)),
    rSquared: Number(rSquared.toFixed(2)),
    consistencyScore,
    trendLabel,
    confidenceBand: [
      Math.round(clamp(predictedNextScore - margin, 0, 100)),
      Math.round(clamp(predictedNextScore + margin, 0, 100)),
    ],
  };
}

export function determineAdaptiveDifficulty(
  currentDifficulty: 'Beginner' | 'Intermediate' | 'Advanced',
  recentCorrectStreak: number,
  recentWrongStreak: number,
): 'Beginner' | 'Intermediate' | 'Advanced' {
  const levels: Array<'Beginner' | 'Intermediate' | 'Advanced'> = ['Beginner', 'Intermediate', 'Advanced'];
  const idx = levels.indexOf(currentDifficulty);
  if (recentCorrectStreak >= 2 && idx < 2) return levels[idx + 1];
  if (recentWrongStreak >= 2 && idx > 0) return levels[idx - 1];
  return currentDifficulty;
}

export function classifyLearningLevel(avgScore: number, completedTopics: number): string {
  if (avgScore >= 85 && completedTopics >= 6) return 'Advanced';
  if (avgScore >= 65 || completedTopics >= 3) return 'Intermediate';
  return 'Foundational';
}

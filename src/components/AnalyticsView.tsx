import { useEffect, useState } from 'react';
import { Bar, Line } from 'react-chartjs-2';
import { authFetch } from '../lib/firebase.ts';
import type { PredictionData } from '../types.ts';

interface AnalyticsPayload {
  accuracyPercent: number;
  totalAttempts: number;
  totalQuestionsAnswered: number;
  subjectStats: Array<{
    subject: string;
    averageScore: number;
    attempts: number;
    topicMastery: number;
  }>;
  weeklyProgress: Array<{
    label: string;
    avgScore: number | null;
    studyMinutes: number;
  }>;
  monthlyProgress: Array<{
    label: string;
    avgScore: number | null;
    attempts: number;
  }>;
  scoreHistory: Array<{
    label: string;
    score: number;
    date: string;
  }>;
  prediction: PredictionData;
}

export function AnalyticsView() {
  const [data, setData] = useState<AnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    authFetch('/api/analytics')
      .then((r) => r.json().then((j) => ({ ok: r.ok, j })))
      .then(({ ok, j }) => {
        if (!ok) throw new Error(j.error || 'Could not load analytics.');
        setData(j);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Analytics unavailable.'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-28 rounded-2xl bg-[#0B1424]" />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="h-72 rounded-2xl bg-[#0B1424]" />
          <div className="h-72 rounded-2xl bg-[#0B1424]" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="glass-panel rounded-2xl p-8 text-center text-sm text-red-300">
        {error || 'Unable to render analytics.'}
      </div>
    );
  }

  const baseScale = {
    x: {
      ticks: { color: '#8FA9C4', font: { size: 11 } },
      grid: { display: false },
    },
    y: {
      min: 0,
      max: 100,
      ticks: { color: '#8FA9C4', stepSize: 25, font: { size: 11 } },
      grid: { color: 'rgba(143,169,196,0.1)' },
    },
  };

  const tooltipCfg = {
    backgroundColor: '#0B1424',
    titleColor: '#F5FAFF',
    bodyColor: '#00E5FF',
    borderColor: 'rgba(0,229,255,0.35)',
    borderWidth: 1,
  };

  const trendLabels = [
    ...data.scoreHistory.map((h) => h.label),
    ...(data.totalAttempts > 0 ? ['Predicted'] : []),
  ];
  const actualSeries = [
    ...data.scoreHistory.map((h) => h.score),
    ...(data.totalAttempts > 0 ? [null] : []),
  ];
  const forecastSeries = data.scoreHistory.map((h, i) =>
    i === data.scoreHistory.length - 1 ? h.score : null,
  );
  if (data.totalAttempts > 0) forecastSeries.push(data.prediction.predictedNextScore);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl lg:text-3xl font-semibold text-[#F5FAFF]">
          AI Performance Analytics
        </h1>
        <p className="text-sm text-[#8FA9C4] mt-1">
          Interactive telemetry and weighted regression forecasting calculated from your real assessment records.
        </p>
      </div>

      {/* ML Model Summary Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="glass-panel rounded-xl p-5">
          <p className="text-xs text-[#8FA9C4]">Predicted Next Score</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-[#00E5FF] mt-1">
            {data.totalAttempts > 0 ? `${data.prediction.predictedNextScore}%` : '—'}
          </p>
          <p className="text-xs text-[#8FA9C4] mt-1">
            Band: {data.totalAttempts > 0 ? `${data.prediction.confidenceBand[0]}–${data.prediction.confidenceBand[1]}%` : 'Pending data'}
          </p>
        </div>

        <div className="glass-panel rounded-xl p-5">
          <p className="text-xs text-[#8FA9C4]">Overall Accuracy</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-[#F5FAFF] mt-1">
            {data.accuracyPercent}%
          </p>
          <p className="text-xs text-[#8FA9C4] mt-1">
            {data.totalQuestionsAnswered} questions graded
          </p>
        </div>

        <div className="glass-panel rounded-xl p-5">
          <p className="text-xs text-[#8FA9C4]">Consistency Index</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-[#F5FAFF] mt-1">
            {data.prediction.consistencyScore}%
          </p>
          <p className="text-xs text-[#8FA9C4] mt-1">
            Trend: {data.prediction.trendLabel}
          </p>
        </div>

        <div className="glass-panel rounded-xl p-5">
          <p className="text-xs text-[#8FA9C4]">Regression Fit</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-[#F5FAFF] mt-1">
            R² {data.prediction.rSquared.toFixed(2)}
          </p>
          <p className="text-xs text-[#8FA9C4] mt-1">
            Slope: {data.prediction.slopePerAttempt >= 0 ? '+' : ''}
            {data.prediction.slopePerAttempt} pts/exam
          </p>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="glass-panel rounded-2xl p-6 space-y-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#F5FAFF]">
              Subject Mastery vs Average Score
            </h2>
            <p className="text-xs text-[#8FA9C4]">Comparison of topic completion and quiz performance</p>
          </div>
          <div className="h-64">
            <Bar
              data={{
                labels: data.subjectStats.map((s) => s.subject),
                datasets: [
                  {
                    label: 'Avg Score (%)',
                    data: data.subjectStats.map((s) => s.averageScore),
                    backgroundColor: 'rgba(0,229,255,0.78)',
                    borderRadius: 5,
                  },
                  {
                    label: 'Topic Mastery (%)',
                    data: data.subjectStats.map((s) => s.topicMastery),
                    backgroundColor: 'rgba(0,123,255,0.68)',
                    borderRadius: 5,
                  },
                ],
              }}
              options={{
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                  legend: { labels: { color: '#8FA9C4', font: { size: 11 } } },
                  tooltip: tooltipCfg,
                },
                scales: baseScale,
              }}
            />
          </div>
        </section>

        <section className="glass-panel rounded-2xl p-6 space-y-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#F5FAFF]">
              Score Trajectory & ML Forecast
            </h2>
            <p className="text-xs text-[#8FA9C4]">Chronological attempts with weighted OLS projection</p>
          </div>
          {data.scoreHistory.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-sm text-[#8FA9C4]">
              Complete at least one assessment to generate your predictive curve.
            </div>
          ) : (
            <div className="h-64">
              <Line
                data={{
                  labels: trendLabels,
                  datasets: [
                    {
                      label: 'Actual Score (%)',
                      data: actualSeries,
                      borderColor: '#00E5FF',
                      backgroundColor: 'rgba(0,229,255,0.16)',
                      tension: 0.35,
                      fill: true,
                    },
                    {
                      label: 'ML Projection (%)',
                      data: forecastSeries,
                      borderColor: '#38BDF8',
                      borderDash: [6, 5],
                      pointRadius: 5,
                      tension: 0.2,
                    },
                  ],
                }}
                options={{
                  responsive: true,
                  maintainAspectRatio: false,
                  plugins: {
                    legend: { labels: { color: '#8FA9C4', font: { size: 11 } } },
                    tooltip: tooltipCfg,
                  },
                  scales: baseScale,
                }}
              />
            </div>
          )}
        </section>

        <section className="glass-panel rounded-2xl p-6 space-y-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#F5FAFF]">
              Weekly Study Minutes
            </h2>
            <p className="text-xs text-[#8FA9C4]">Active learning duration over the past 7 days</p>
          </div>
          <div className="h-64">
            <Bar
              data={{
                labels: data.weeklyProgress.map((w) => w.label),
                datasets: [
                  {
                    label: 'Study Minutes',
                    data: data.weeklyProgress.map((w) => w.studyMinutes),
                    backgroundColor: 'rgba(0,229,255,0.68)',
                    borderRadius: 6,
                    maxBarThickness: 32,
                  },
                ],
              }}
              options={{
                responsive: true,
                maintainAspectRatio: false,
                plugins: { legend: { display: false }, tooltip: tooltipCfg },
                scales: {
                  x: { ticks: { color: '#8FA9C4', font: { size: 11 } }, grid: { display: false } },
                  y: { ticks: { color: '#8FA9C4', font: { size: 11 } }, grid: { color: 'rgba(143,169,196,0.1)' } },
                },
              }}
            />
          </div>
        </section>

        <section className="glass-panel rounded-2xl p-6 space-y-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#F5FAFF]">
              Monthly Progress Trend
            </h2>
            <p className="text-xs text-[#8FA9C4]">Six-month average assessment score progression</p>
          </div>
          <div className="h-64">
            <Line
              data={{
                labels: data.monthlyProgress.map((m) => m.label),
                datasets: [
                  {
                    label: 'Monthly Avg (%)',
                    data: data.monthlyProgress.map((m) => m.avgScore),
                    borderColor: '#007BFF',
                    backgroundColor: 'rgba(0,123,255,0.18)',
                    spanGaps: true,
                    tension: 0.35,
                    fill: true,
                  },
                ],
              }}
              options={{
                responsive: true,
                maintainAspectRatio: false,
                plugins: { legend: { display: false }, tooltip: tooltipCfg },
                scales: baseScale,
              }}
            />
          </div>
        </section>
      </div>
    </div>
  );
}

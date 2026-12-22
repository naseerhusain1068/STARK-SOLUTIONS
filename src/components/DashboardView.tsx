import { useEffect, useState, type FormEvent } from 'react';
import { Bar } from 'react-chartjs-2';
import {
  ArrowRight,
  Check,
  Clock,
  Flame,
  GraduationCap,
  Settings,
  Target,
  TrendingUp,
  X,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { AppView, DashboardPayload, UserProfile } from '../types.ts';

interface DashboardViewProps {
  onNavigate: (view: AppView) => void;
  onProfileUpdated: (user: UserProfile) => void;
}

export function DashboardView({ onNavigate, onProfileUpdated }: DashboardViewProps) {
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editingProfile, setEditingProfile] = useState(false);

  const [displayName, setDisplayName] = useState('');
  const [bio, setBio] = useState('');
  const [dailyGoalMinutes, setDailyGoalMinutes] = useState(60);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch('/api/dashboard');
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not load dashboard.');
      setData(json);
      setDisplayName(json.user.displayName);
      setBio(json.user.bio);
      setDailyGoalMinutes(json.user.dailyGoalMinutes);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch dashboard data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleRecAction = async (id: number, status: 'completed' | 'dismissed') => {
    try {
      const res = await authFetch(`/api/recommendations/${id}/status`, {
        method: 'POST',
        body: JSON.stringify({ status }),
      });
      if (res.ok && data) {
        setData({
          ...data,
          recommendations: data.recommendations.filter((r) => r.id !== id),
        });
      }
    } catch {
      // Ignore transient
    }
  };

  const handleProfileSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await authFetch('/api/me', {
        method: 'PATCH',
        body: JSON.stringify({ displayName, bio, dailyGoalMinutes: Number(dailyGoalMinutes) }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Update failed.');
      onProfileUpdated(json.user);
      setEditingProfile(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Profile update failed.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-24 rounded-2xl bg-[#0B1424]" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 rounded-xl bg-[#0B1424]" />
          ))}
        </div>
        <div className="h-72 rounded-2xl bg-[#0B1424]" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="glass-panel rounded-2xl p-8 text-center space-y-4">
        <p className="text-red-300 text-sm">{error || 'Dashboard data unavailable.'}</p>
        <button
          onClick={() => void load()}
          className="px-4 py-2 rounded-lg bg-[#00E5FF] text-[#050B16] text-sm font-semibold cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  const goalPct = Math.min(
    100,
    Math.round((data.kpis.todayMinutes / Math.max(1, data.kpis.dailyGoalMinutes)) * 100),
  );

  const chartData = {
    labels: data.subjectPerformance.map((s) => s.name),
    datasets: [
      {
        label: 'Average Score (%)',
        data: data.subjectPerformance.map((s) => s.avgScore),
        backgroundColor: 'rgba(0, 229, 255, 0.72)',
        borderColor: '#00E5FF',
        borderWidth: 1,
        borderRadius: 6,
        maxBarThickness: 38,
      },
    ],
  };

  const chartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: '#0B1424',
        titleColor: '#F5FAFF',
        bodyColor: '#00E5FF',
        borderColor: 'rgba(0,229,255,0.35)',
        borderWidth: 1,
      },
    },
    scales: {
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
    },
  };

  return (
    <div className="space-y-6">
      {/* Header / Greeting */}
      <section className="glass-panel rounded-2xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-[#00E5FF]">
            {data.user.role.charAt(0).toUpperCase() + data.user.role.slice(1)} Workspace · Level: {data.kpis.learningLevel}
          </p>
          <h1 className="font-display text-2xl lg:text-3xl font-semibold text-[#F5FAFF]">
            Welcome back, {data.user.displayName}
          </h1>
          <p className="text-sm text-[#8FA9C4] max-w-xl">
            {data.kpis.assessmentsTaken > 0
              ? `Predicted next assessment score: ${data.prediction.predictedNextScore}% (${data.prediction.trendLabel}).`
              : 'Complete a topic or take a diagnostic quiz to activate personalized score predictions.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={() => setEditingProfile(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[#00E5FF]/25 text-sm text-[#F5FAFF] hover:border-[#00E5FF] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Settings size={15} />
            Edit Profile
          </button>
          <button
            onClick={() => onNavigate('tutor')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#00E5FF] text-[#050B16] text-sm font-semibold hover:bg-[#40ECFF] transition-colors cursor-pointer whitespace-nowrap"
          >
            Ask STARK AI
            <ArrowRight size={15} />
          </button>
        </div>
      </section>

      {/* Primary KPI Grid */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="glass-panel rounded-xl p-5 space-y-2">
          <div className="flex items-center justify-between text-[#8FA9C4] text-xs">
            <span>Total Learning</span>
            <Clock size={16} className="text-[#00E5FF]" />
          </div>
          <p className="font-mono tabular-nums text-2xl font-semibold text-[#F5FAFF]">
            {data.kpis.totalHours} hrs
          </p>
          <p className="text-xs text-[#8FA9C4]">
            Goal: {data.kpis.todayMinutes}/{data.kpis.dailyGoalMinutes} min today
          </p>
        </div>

        <div className="glass-panel rounded-xl p-5 space-y-2">
          <div className="flex items-center justify-between text-[#8FA9C4] text-xs">
            <span>Topics Completed</span>
            <GraduationCap size={16} className="text-[#00E5FF]" />
          </div>
          <p className="font-mono tabular-nums text-2xl font-semibold text-[#F5FAFF]">
            {data.kpis.topicsCompleted}/{data.kpis.totalTopics}
          </p>
          <p className="text-xs text-[#8FA9C4]">
            {data.kpis.coursesEnrolled} active · {data.kpis.totalCoursesAvailable} tracks total
          </p>
        </div>

        <div className="glass-panel rounded-xl p-5 space-y-2">
          <div className="flex items-center justify-between text-[#8FA9C4] text-xs">
            <span>Assessment Average</span>
            <Target size={16} className="text-[#00E5FF]" />
          </div>
          <p className="font-mono tabular-nums text-2xl font-semibold text-[#F5FAFF]">
            {data.kpis.avgScore}%
          </p>
          <p className="text-xs text-[#8FA9C4]">
            {data.kpis.assessmentsTaken} completed attempt{data.kpis.assessmentsTaken === 1 ? '' : 's'}
          </p>
        </div>

        <div className="glass-panel rounded-xl p-5 space-y-2">
          <div className="flex items-center justify-between text-[#8FA9C4] text-xs">
            <span>Learning Streak</span>
            <Flame size={16} className="text-[#00E5FF]" />
          </div>
          <p className="font-mono tabular-nums text-2xl font-semibold text-[#F5FAFF]">
            {data.kpis.streakDays} {data.kpis.streakDays === 1 ? 'day' : 'days'}
          </p>
          <p className="text-xs text-[#8FA9C4]">
            Consistency: {data.prediction.consistencyScore}%
          </p>
        </div>
      </section>

      {/* Main Content Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Subject Performance Chart */}
        <section className="lg:col-span-7 glass-panel rounded-2xl p-6 flex flex-col">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h2 className="font-display text-lg font-semibold text-[#F5FAFF]">
                Subject Performance
              </h2>
              <p className="text-xs text-[#8FA9C4] mt-0.5">
                Average assessment scores across core curriculum tracks
              </p>
            </div>
            <button
              onClick={() => onNavigate('analytics')}
              className="text-xs font-medium text-[#00E5FF] hover:text-[#66F1FF] cursor-pointer whitespace-nowrap"
            >
              Full Analytics
            </button>
          </div>
          <div className="h-64 w-full">
            <Bar data={chartData} options={chartOptions} />
          </div>
        </section>

        {/* Daily Study Goal & Prediction */}
        <section className="lg:col-span-5 glass-panel rounded-2xl p-6 flex flex-col justify-between gap-6">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#F5FAFF]">
              Daily Study Target
            </h2>
            <p className="text-xs text-[#8FA9C4] mt-0.5">
              {data.kpis.dailyGoalMinutes} minutes targeted per day
            </p>
          </div>

          <div className="flex items-center gap-6">
            <div className="relative w-28 h-28 shrink-0">
              <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
                <circle
                  cx="50"
                  cy="50"
                  r="42"
                  fill="none"
                  stroke="rgba(143,169,196,0.16)"
                  strokeWidth="8"
                />
                <circle
                  cx="50"
                  cy="50"
                  r="42"
                  fill="none"
                  stroke="#00E5FF"
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeDasharray={`${(goalPct / 100) * 264} 264`}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="font-mono tabular-nums text-xl font-semibold text-[#F5FAFF]">
                  {goalPct}%
                </span>
              </div>
            </div>
            <div className="space-y-2 text-sm">
              <p className="text-[#F5FAFF] font-medium">
                {data.kpis.todayMinutes} min logged today
              </p>
              <p className="text-xs text-[#8FA9C4] leading-relaxed">
                Complete a chapter in the Learning Hub or submit an assessment to advance your daily target automatically.
              </p>
              <button
                onClick={() => onNavigate('hub')}
                className="text-xs font-semibold text-[#00E5FF] hover:text-[#60F0FF] cursor-pointer"
              >
                Open Learning Hub →
              </button>
            </div>
          </div>

          <div className="pt-4 border-t border-[#00E5FF]/12 flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-1.5 text-[#8FA9C4]">
              <TrendingUp size={14} className="text-[#00E5FF]" />
              Projected Next Score
            </span>
            <span className="font-mono tabular-nums font-semibold text-[#F5FAFF]">
              {data.kpis.assessmentsTaken > 0
                ? `${data.prediction.predictedNextScore}% (${data.prediction.confidenceBand[0]}–${data.prediction.confidenceBand[1]}%)`
                : 'Take first exam'}
            </span>
          </div>
        </section>
      </div>

      {/* Recommendations + Recent Attempts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-6 glass-panel rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-lg font-semibold text-[#F5FAFF]">
                Personalized Learning Path
              </h2>
              <p className="text-xs text-[#8FA9C4] mt-0.5">
                Generated directly from your live assessment performance
              </p>
            </div>
          </div>

          {data.recommendations.length === 0 ? (
            <p className="text-sm text-[#8FA9C4] py-6">
              You are caught up on all active recommendations. Take a new assessment to generate fresh study targets.
            </p>
          ) : (
            <div className="divide-y divide-[#00E5FF]/10">
              {data.recommendations.map((rec) => (
                <div key={rec.id} className="py-4 first:pt-1 last:pb-0 flex items-start justify-between gap-4">
                  <div className="space-y-1">
                    <p className="text-xs text-[#00E5FF]">
                      {rec.recommendedLevel} · {rec.priority === 'high' ? 'High Priority' : 'Recommended'}
                    </p>
                    <p className="text-sm font-semibold text-[#F5FAFF]">{rec.title}</p>
                    <p className="text-xs text-[#8FA9C4] leading-relaxed">{rec.rationale}</p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      onClick={() => onNavigate(rec.actionType === 'practice' ? 'assessments' : 'hub')}
                      className="px-3 py-1.5 rounded-md bg-[#00E5FF]/12 text-[#00E5FF] text-xs font-medium hover:bg-[#00E5FF]/25 transition-colors cursor-pointer"
                    >
                      Open
                    </button>
                    <button
                      onClick={() => void handleRecAction(rec.id, 'completed')}
                      title="Mark done"
                      className="p-1.5 rounded-md text-[#8FA9C4] hover:text-emerald-300 hover:bg-emerald-500/10 cursor-pointer"
                    >
                      <Check size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="lg:col-span-6 glass-panel rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-lg font-semibold text-[#F5FAFF]">
                Recent Assessment Results
              </h2>
              <p className="text-xs text-[#8FA9C4] mt-0.5">
                Latest graded evaluations and adaptive tier reached
              </p>
            </div>
            <button
              onClick={() => onNavigate('assessments')}
              className="text-xs font-medium text-[#00E5FF] hover:text-[#66F1FF] cursor-pointer whitespace-nowrap"
            >
              Take Exam
            </button>
          </div>

          {data.recentAttempts.length === 0 ? (
            <div className="py-10 text-center space-y-3">
              <p className="text-sm text-[#8FA9C4]">No completed assessments yet.</p>
              <button
                onClick={() => onNavigate('assessments')}
                className="px-4 py-2 rounded-lg bg-[#00E5FF] text-[#050B16] text-xs font-semibold cursor-pointer"
              >
                Start First Diagnostic
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-[#8FA9C4] border-b border-[#00E5FF]/12">
                    <th className="py-2 pr-3 font-medium">Assessment</th>
                    <th className="py-2 px-3 font-medium">Level</th>
                    <th className="py-2 pl-3 font-medium text-right">Score</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#00E5FF]/8">
                  {data.recentAttempts.map((att) => (
                    <tr key={att.id} className="hover:bg-[#00E5FF]/5">
                      <td className="py-3 pr-3">
                        <p className="text-[#F5FAFF] font-medium truncate max-w-[200px]">
                          {att.title}
                        </p>
                        <p className="text-xs text-[#8FA9C4]">{att.subjectName}</p>
                      </td>
                      <td className="py-3 px-3 text-xs text-[#8FA9C4] whitespace-nowrap">
                        {att.difficultyAchieved}
                      </td>
                      <td className="py-3 pl-3 text-right font-mono tabular-nums font-semibold text-[#F5FAFF]">
                        {att.scorePercent}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Edit Profile Modal */}
      {editingProfile && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleProfileSave}
            className="w-full max-w-md glass-panel rounded-2xl p-6 space-y-5 border border-[#00E5FF]/30"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-[#F5FAFF]">Edit Student Profile</h3>
              <button
                type="button"
                onClick={() => setEditingProfile(false)}
                className="text-[#8FA9C4] hover:text-[#F5FAFF] cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <label className="block space-y-1.5">
              <span className="text-xs text-[#8FA9C4]">Display Name</span>
              <input
                type="text"
                required
                minLength={2}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full px-3.5 py-2 rounded-lg bg-[#050B16] border border-[#00E5FF]/25 text-sm text-[#F5FAFF] focus:outline-none focus:border-[#00E5FF]"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs text-[#8FA9C4]">Daily Study Goal (minutes)</span>
              <input
                type="number"
                min={10}
                max={480}
                value={dailyGoalMinutes}
                onChange={(e) => setDailyGoalMinutes(Number(e.target.value))}
                className="w-full px-3.5 py-2 rounded-lg bg-[#050B16] border border-[#00E5FF]/25 text-sm text-[#F5FAFF] font-mono focus:outline-none focus:border-[#00E5FF]"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs text-[#8FA9C4]">Academic Focus / Bio</span>
              <textarea
                rows={3}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                className="w-full px-3.5 py-2 rounded-lg bg-[#050B16] border border-[#00E5FF]/25 text-sm text-[#F5FAFF] focus:outline-none focus:border-[#00E5FF] resize-none"
              />
            </label>
            <div className="flex justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={() => setEditingProfile(false)}
                className="px-4 py-2 rounded-lg text-sm text-[#8FA9C4] hover:text-[#F5FAFF] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 rounded-lg bg-[#00E5FF] text-[#050B16] text-sm font-semibold cursor-pointer disabled:opacity-60"
              >
                {saving ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

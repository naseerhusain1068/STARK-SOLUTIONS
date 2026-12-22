import { useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  ChevronRight,
  Clock,
  Sparkles,
  XCircle,
  ArrowLeft,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type {
  ActiveQuestion,
  AssessmentSummary,
  GradedQuestionResult,
  SubjectFull,
} from '../types.ts';

interface AssessmentViewProps {
  preselectedAssessmentId?: number | null;
  onClearPreselect?: () => void;
}

export function AssessmentView({
  preselectedAssessmentId,
  onClearPreselect,
}: AssessmentViewProps) {
  const [assessments, setAssessments] = useState<AssessmentSummary[]>([]);
  const [subjects, setSubjects] = useState<SubjectFull[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Generator state
  const [genSubjectId, setGenSubjectId] = useState<number>(1);
  const [genTopic, setGenTopic] = useState('');
  const [genDifficulty, setGenDifficulty] = useState<'Beginner' | 'Intermediate' | 'Advanced'>('Intermediate');
  const [genCount, setGenCount] = useState(5);
  const [generating, setGenerating] = useState(false);

  // Active exam state
  const [activeMeta, setActiveMeta] = useState<AssessmentSummary | null>(null);
  const [questions, setQuestions] = useState<ActiveQuestion[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [submitting, setSubmitting] = useState(false);

  // Results state
  const [results, setResults] = useState<{
    breakdown: GradedQuestionResult[];
    summary: {
      scorePercent: number;
      correctCount: number;
      totalCount: number;
      adaptiveNextLevel: string;
      weakTopics: string[];
    };
  } | null>(null);

  const loadList = async () => {
    setLoading(true);
    setError(null);
    try {
      const [aRes, cRes] = await Promise.all([
        authFetch('/api/assessments'),
        authFetch('/api/curriculum'),
      ]);
      const aJson = await aRes.json();
      const cJson = await cRes.json();
      if (!aRes.ok) throw new Error(aJson.error || 'Could not load assessments.');
      setAssessments(aJson.assessments ?? []);
      const subjs = (cJson.subjects ?? []) as SubjectFull[];
      setSubjects(subjs);
      if (subjs.length > 0) setGenSubjectId((prev) => prev || subjs[0].id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch assessments.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadList();
  }, []);

  const startAssessment = async (id: number) => {
    setError(null);
    setResults(null);
    try {
      const res = await authFetch(`/api/assessments/${id}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not open assessment.');
      setActiveMeta(json.assessment);
      setQuestions(json.questions);
      setCurrentIdx(0);
      setAnswers({});
      setSecondsLeft((json.assessment.durationMinutes || 10) * 60);
      setElapsedSec(0);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to launch assessment.');
    }
  };

  useEffect(() => {
    if (preselectedAssessmentId) {
      void startAssessment(preselectedAssessmentId);
      onClearPreselect?.();
    }
  }, [preselectedAssessmentId, onClearPreselect]);

  // Countdown timer
  useEffect(() => {
    if (!activeMeta || results) return;
    const timer = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [activeMeta, results]);

  const handleGenerate = async (e: FormEvent) => {
    e.preventDefault();
    if (!genTopic.trim() || generating) return;
    setGenerating(true);
    setError(null);
    try {
      const res = await authFetch('/api/assessments/generate', {
        method: 'POST',
        body: JSON.stringify({
          subjectId: Number(genSubjectId),
          topicTitle: genTopic.trim(),
          difficulty: genDifficulty,
          questionCount: Number(genCount),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Quiz generation failed.');
      setGenTopic('');
      setActiveMeta(json.assessment);
      setQuestions(json.questions);
      setCurrentIdx(0);
      setAnswers({});
      setResults(null);
      setSecondsLeft((json.assessment.durationMinutes || 10) * 60);
      setElapsedSec(0);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not generate quiz.');
    } finally {
      setGenerating(false);
    }
  };

  const handleSubmitExam = async () => {
    if (!activeMeta || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const payload = {
        durationSec: elapsedSec,
        answers: questions.map((q) => ({
          questionId: q.id,
          selectedIndex: answers[q.id] ?? -1,
          timeSpentSec: Math.round(elapsedSec / Math.max(1, questions.length)),
        })),
      };
      const res = await authFetch(`/api/assessments/${activeMeta.id}/submit`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Evaluation failed.');
      setResults({ breakdown: json.breakdown, summary: json.summary });
      void loadList();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit exam.');
    } finally {
      setSubmitting(false);
    }
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  // Active Quiz View
  if (activeMeta && !results) {
    const q = questions[currentIdx];
    const answeredCount = Object.keys(answers).length;
    return (
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="glass-panel rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-0.5">
            <button
              onClick={() => setActiveMeta(null)}
              className="inline-flex items-center gap-1.5 text-xs text-[#8FA9C4] hover:text-[#F5FAFF] cursor-pointer mb-1"
            >
              <ArrowLeft size={13} /> Exit Exam
            </button>
            <h1 className="font-display text-xl font-semibold text-[#F5FAFF]">{activeMeta.title}</h1>
            <p className="text-xs text-[#8FA9C4]">
              {activeMeta.subjectName} · {activeMeta.difficulty} · Question {currentIdx + 1} of {questions.length}
            </p>
          </div>
          <div
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg font-mono tabular-nums text-sm font-semibold border ${
              secondsLeft < 60
                ? 'border-red-400/50 text-red-300 bg-red-500/10'
                : 'border-[#00E5FF]/35 text-[#00E5FF] bg-[#00E5FF]/10'
            }`}
          >
            <Clock size={16} />
            {formatTimer(secondsLeft)}
          </div>
        </div>

        {/* Progress track */}
        <div className="h-1.5 w-full rounded-full bg-[#0B1424] overflow-hidden">
          <div
            className="h-full bg-[#00E5FF] transition-all duration-200"
            style={{ width: `${((currentIdx + 1) / Math.max(1, questions.length)) * 100}%` }}
          />
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-red-500/10 border border-red-400/35 text-sm text-red-200">
            {error}
          </div>
        )}

        {q && (
          <div className="glass-panel rounded-2xl p-6 lg:p-8 space-y-6">
            <div className="space-y-2">
              <p className="text-xs font-medium text-[#00E5FF]">Difficulty: {q.difficulty}</p>
              <h2 className="font-display text-xl text-[#F5FAFF] leading-snug">{q.questionText}</h2>
            </div>

            <div className="space-y-3">
              {q.options.map((opt, idx) => {
                const selected = answers[q.id] === idx;
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: idx }))}
                    className={`w-full text-left p-4 rounded-xl border transition-colors flex items-start gap-3 cursor-pointer ${
                      selected
                        ? 'border-[#00E5FF] bg-[#00E5FF]/12 text-[#F5FAFF]'
                        : 'border-[#00E5FF]/15 bg-[#050B16]/70 text-[#8FA9C4] hover:border-[#00E5FF]/40 hover:text-[#F5FAFF]'
                    }`}
                  >
                    <span className="font-mono text-xs font-semibold text-[#00E5FF] mt-0.5">
                      {String.fromCharCode(65 + idx)}.
                    </span>
                    <span className="text-sm">{opt}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-[#00E5FF]/12">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                  disabled={currentIdx === 0}
                  className="px-4 py-2 rounded-lg border border-[#00E5FF]/20 text-sm text-[#8FA9C4] hover:text-[#F5FAFF] disabled:opacity-40 cursor-pointer"
                >
                  Previous
                </button>
                {currentIdx < questions.length - 1 ? (
                  <button
                    type="button"
                    onClick={() => setCurrentIdx((i) => Math.min(questions.length - 1, i + 1))}
                    className="px-5 py-2 rounded-lg bg-[#007BFF] text-[#F5FAFF] text-sm font-medium hover:bg-[#1E8BFF] cursor-pointer"
                  >
                    Next Question
                  </button>
                ) : null}
              </div>

              <button
                type="button"
                onClick={() => void handleSubmitExam()}
                disabled={submitting}
                className="px-6 py-2.5 rounded-lg bg-[#00E5FF] text-[#050B16] text-sm font-semibold hover:bg-[#49EEFF] cursor-pointer disabled:opacity-60"
              >
                {submitting ? 'Evaluating...' : `Submit Exam (${answeredCount}/${questions.length})`}
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  // Results View
  if (activeMeta && results) {
    return (
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="glass-panel rounded-2xl p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2">
            <p className="text-xs font-medium text-[#00E5FF]">Evaluation Complete</p>
            <h1 className="font-display text-3xl font-semibold text-[#F5FAFF]">
              Score: <span className="font-mono tabular-nums">{results.summary.scorePercent}%</span>
            </h1>
            <p className="text-sm text-[#8FA9C4]">
              {results.summary.correctCount} of {results.summary.totalCount} correct · Adaptive next level:{' '}
              <span className="text-[#F5FAFF] font-medium">{results.summary.adaptiveNextLevel}</span>
            </p>
            {results.summary.weakTopics.length > 0 && (
              <p className="text-xs text-amber-300">
                Topics flagged for review: {results.summary.weakTopics.join(', ')}
              </p>
            )}
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={() => {
                setResults(null);
                setActiveMeta(null);
              }}
              className="px-5 py-2.5 rounded-lg bg-[#00E5FF] text-[#050B16] text-sm font-semibold cursor-pointer"
            >
              Back to Assessments
            </button>
          </div>
        </div>

        <div className="space-y-4">
          {results.breakdown.map((item, idx) => (
            <div key={item.questionId} className="glass-panel rounded-xl p-5 space-y-3">
              <div className="flex items-start justify-between gap-4">
                <p className="text-sm font-semibold text-[#F5FAFF]">
                  {idx + 1}. {item.questionText}
                </p>
                <span
                  className={`inline-flex items-center gap-1.5 text-xs font-medium shrink-0 ${
                    item.isCorrect ? 'text-emerald-300' : 'text-red-300'
                  }`}
                >
                  {item.isCorrect ? <CheckCircle2 size={15} /> : <XCircle size={15} />}
                  {item.isCorrect ? 'Correct' : 'Incorrect'}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                <p className="text-[#8FA9C4]">
                  Your answer:{' '}
                  <span className="text-[#F5FAFF]">
                    {item.selectedIndex >= 0 ? item.options[item.selectedIndex] : 'Not answered'}
                  </span>
                </p>
                <p className="text-[#8FA9C4]">
                  Correct answer:{' '}
                  <span className="text-emerald-300">{item.options[item.correctIndex]}</span>
                </p>
              </div>
              <p className="text-xs text-[#8FA9C4] leading-relaxed border-t border-[#00E5FF]/10 pt-2.5">
                {item.explanation}
              </p>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl lg:text-3xl font-semibold text-[#F5FAFF]">
          Smart Assessment Center
        </h1>
        <p className="text-sm text-[#8FA9C4] mt-1">
          Take timed adaptive examinations or generate custom AI quizzes tailored to any topic.
        </p>
      </div>

      {error && (
        <div className="p-3.5 rounded-lg bg-red-500/10 border border-red-400/35 text-sm text-red-200">
          {error}
        </div>
      )}

      {/* AI Quiz Generator */}
      <form onSubmit={handleGenerate} className="glass-panel rounded-2xl p-6 space-y-4">
        <div className="flex items-center gap-2 text-[#00E5FF]">
          <Sparkles size={18} />
          <h2 className="font-display text-lg font-semibold text-[#F5FAFF]">
            Generate Custom AI Assessment
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
          <label className="md:col-span-3 space-y-1.5">
            <span className="text-xs text-[#8FA9C4]">Subject</span>
            <select
              value={genSubjectId}
              onChange={(e) => setGenSubjectId(Number(e.target.value))}
              className="w-full px-3 py-2.5 rounded-lg bg-[#050B16] border border-[#00E5FF]/20 text-sm text-[#F5FAFF] focus:outline-none focus:border-[#00E5FF]"
            >
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label className="md:col-span-4 space-y-1.5">
            <span className="text-xs text-[#8FA9C4]">Focus Topic</span>
            <input
              type="text"
              required
              minLength={2}
              value={genTopic}
              onChange={(e) => setGenTopic(e.target.value)}
              placeholder="e.g., Backpropagation, SQL Indexing"
              className="w-full px-3 py-2.5 rounded-lg bg-[#050B16] border border-[#00E5FF]/20 text-sm text-[#F5FAFF] placeholder:text-[#8FA9C4]/50 focus:outline-none focus:border-[#00E5FF]"
            />
          </label>
          <label className="md:col-span-2 space-y-1.5">
            <span className="text-xs text-[#8FA9C4]">Difficulty</span>
            <select
              value={genDifficulty}
              onChange={(e) =>
                setGenDifficulty(e.target.value as 'Beginner' | 'Intermediate' | 'Advanced')
              }
              className="w-full px-3 py-2.5 rounded-lg bg-[#050B16] border border-[#00E5FF]/20 text-sm text-[#F5FAFF] focus:outline-none focus:border-[#00E5FF]"
            >
              <option value="Beginner">Beginner</option>
              <option value="Intermediate">Intermediate</option>
              <option value="Advanced">Advanced</option>
            </select>
          </label>
          <label className="md:col-span-1 space-y-1.5">
            <span className="text-xs text-[#8FA9C4]">Items</span>
            <input
              type="number"
              min={3}
              max={10}
              value={genCount}
              onChange={(e) => setGenCount(Number(e.target.value))}
              className="w-full px-3 py-2.5 rounded-lg bg-[#050B16] border border-[#00E5FF]/20 text-sm text-[#F5FAFF] font-mono focus:outline-none focus:border-[#00E5FF]"
            />
          </label>
          <div className="md:col-span-2 flex items-end">
            <button
              type="submit"
              disabled={generating}
              className="w-full py-2.5 px-4 rounded-lg bg-[#00E5FF] text-[#050B16] text-sm font-semibold hover:bg-[#49EEFF] transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              {generating ? 'Building...' : 'Create Quiz'}
            </button>
          </div>
        </div>
      </form>

      {/* Assessment Directory */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 animate-pulse">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-44 rounded-xl bg-[#0B1424]" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {assessments.map((a) => (
            <article key={a.id} className="glass-panel glass-panel-hover rounded-xl p-5 flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <p className="text-xs text-[#8FA9C4]">
                  {a.subjectName} · {a.difficulty}
                  {a.isAiGenerated ? ' · AI Generated' : ''}
                </p>
                <h3 className="font-display text-lg font-semibold text-[#F5FAFF]">{a.title}</h3>
                <p className="text-xs text-[#8FA9C4] leading-relaxed">{a.description}</p>
              </div>
              <div className="space-y-3">
                <p className="text-xs font-mono tabular-nums text-[#8FA9C4]">
                  {a.totalQuestions} questions · {a.durationMinutes} min
                  {a.bestScore !== null ? ` · Best ${a.bestScore}%` : ''}
                </p>
                <button
                  onClick={() => void startAssessment(a.id)}
                  className="w-full inline-flex items-center justify-center gap-2 py-2 rounded-lg border border-[#00E5FF]/35 text-[#00E5FF] text-xs font-semibold hover:bg-[#00E5FF] hover:text-[#050B16] transition-colors cursor-pointer"
                >
                  {a.attemptsCount > 0 ? 'Retake Assessment' : 'Start Assessment'}
                  <ChevronRight size={14} />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

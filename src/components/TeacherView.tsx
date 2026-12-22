import { useEffect, useState, type FormEvent } from 'react';
import { AlertTriangle, Plus, Users } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';

interface TeacherOverview {
  stats: {
    totalStudents: number;
    totalClasses: number;
    classAverage: number;
    strugglingCount: number;
  };
  classes: Array<{
    id: number;
    name: string;
    subjectName: string;
    joinCode: string;
    description: string;
    studentCount: number;
  }>;
  students: Array<{
    id: number;
    displayName: string;
    email: string;
    learningLevel: string;
    totalHours: number;
    assessmentsTaken: number;
    avgScore: number | null;
    topicsCompleted: number;
    needsSupport: boolean;
  }>;
  strugglingStudents: Array<{
    id: number;
    displayName: string;
    email: string;
    avgScore: number | null;
  }>;
  subjects: Array<{ id: number; name: string }>;
}

export function TeacherView() {
  const [data, setData] = useState<TeacherOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Create class form
  const [className, setClassName] = useState('');
  const [classSubjectId, setClassSubjectId] = useState(1);
  const [classDesc, setClassDesc] = useState('');
  const [creatingClass, setCreatingClass] = useState(false);

  // Quick manual assessment form
  const [examTitle, setExamTitle] = useState('');
  const [examSubjectId, setExamSubjectId] = useState(1);
  const [examDifficulty, setExamDifficulty] = useState<'Beginner' | 'Intermediate' | 'Advanced'>('Intermediate');
  const [qText, setQText] = useState('');
  const [optA, setOptA] = useState('');
  const [optB, setOptB] = useState('');
  const [optC, setOptC] = useState('');
  const [optD, setOptD] = useState('');
  const [correctIdx, setCorrectIdx] = useState(0);
  const [qExp, setQExp] = useState('');
  const [creatingExam, setCreatingExam] = useState(false);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch('/api/teacher/overview');
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Teacher access denied.');
      setData(json);
      if (json.subjects?.length) {
        setClassSubjectId((p) => p || json.subjects[0].id);
        setExamSubjectId((p) => p || json.subjects[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load teacher dashboard.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleCreateClass = async (e: FormEvent) => {
    e.preventDefault();
    setCreatingClass(true);
    setError(null);
    setNotice(null);
    try {
      const res = await authFetch('/api/teacher/classes', {
        method: 'POST',
        body: JSON.stringify({
          name: className,
          subjectId: Number(classSubjectId),
          description: classDesc,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to create class.');
      setClassName('');
      setClassDesc('');
      setNotice(`Created class "${json.class.name}" with join code ${json.class.joinCode}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create class.');
    } finally {
      setCreatingClass(false);
    }
  };

  const handleCreateExam = async (e: FormEvent) => {
    e.preventDefault();
    setCreatingExam(true);
    setError(null);
    setNotice(null);
    try {
      const res = await authFetch('/api/teacher/assessments', {
        method: 'POST',
        body: JSON.stringify({
          title: examTitle,
          subjectId: Number(examSubjectId),
          difficulty: examDifficulty,
          durationMinutes: 15,
          description: 'Instructor-authored assessment.',
          questions: [
            {
              questionText: qText,
              options: [optA, optB, optC, optD],
              correctIndex: Number(correctIdx),
              explanation: qExp,
            },
          ],
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to create assessment.');
      setExamTitle('');
      setQText('');
      setOptA('');
      setOptB('');
      setOptC('');
      setOptD('');
      setQExp('');
      setNotice(`Published assessment "${json.assessment.title}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create assessment.');
    } finally {
      setCreatingExam(false);
    }
  };

  if (loading) {
    return <div className="h-72 rounded-2xl bg-[#0B1424] animate-pulse" />;
  }

  if (error && !data) {
    return (
      <div className="glass-panel rounded-2xl p-8 text-center text-sm text-red-300">
        {error}
      </div>
    );
  }

  if (!data) return null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl lg:text-3xl font-semibold text-[#F5FAFF]">
          Teacher Dashboard
        </h1>
        <p className="text-sm text-[#8FA9C4] mt-1">
          Manage classes, monitor student progress, identify learners needing support, and author assessments.
        </p>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-500/10 border border-red-400/35 text-sm text-red-200">
          {error}
        </div>
      )}
      {notice && (
        <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-400/35 text-sm text-emerald-200">
          {notice}
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Total Students', value: String(data.stats.totalStudents) },
          { label: 'Active Classes', value: String(data.stats.totalClasses) },
          { label: 'Class Average', value: `${data.stats.classAverage}%` },
          { label: 'Need Support', value: String(data.stats.strugglingCount) },
        ].map((k) => (
          <div key={k.label} className="glass-panel rounded-xl p-5">
            <p className="text-xs text-[#8FA9C4]">{k.label}</p>
            <p className="font-mono tabular-nums text-2xl font-semibold text-[#F5FAFF] mt-1">
              {k.value}
            </p>
          </div>
        ))}
      </div>

      {/* Struggling Student Alert */}
      {data.strugglingStudents.length > 0 && (
        <div className="rounded-xl border border-amber-400/35 bg-amber-500/10 p-4 flex items-start gap-3">
          <AlertTriangle size={18} className="text-amber-300 shrink-0 mt-0.5" />
          <div className="text-sm text-amber-100">
            <p className="font-semibold">Students scoring below 60% average</p>
            <p className="text-xs text-amber-200/80 mt-1">
              {data.strugglingStudents
                .map((s) => `${s.displayName} (${s.avgScore ?? 0}%)`)
                .join(' · ')}
            </p>
          </div>
        </div>
      )}

      {/* Student Roster Table */}
      <section className="glass-panel rounded-2xl p-6 space-y-4">
        <div className="flex items-center gap-2 text-[#00E5FF]">
          <Users size={18} />
          <h2 className="font-display text-lg font-semibold text-[#F5FAFF]">Student Performance Roster</h2>
        </div>

        {data.students.length === 0 ? (
          <p className="text-sm text-[#8FA9C4] py-4">No student accounts registered yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-[#8FA9C4] border-b border-[#00E5FF]/12">
                  <th className="py-2 pr-4 font-medium">Student</th>
                  <th className="py-2 px-3 font-medium">Level</th>
                  <th className="py-2 px-3 font-medium text-right">Topics</th>
                  <th className="py-2 px-3 font-medium text-right">Hours</th>
                  <th className="py-2 pl-3 font-medium text-right">Avg Score</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#00E5FF]/8">
                {data.students.map((st) => (
                  <tr key={st.id} className="hover:bg-[#00E5FF]/5">
                    <td className="py-3 pr-4">
                      <p className="text-[#F5FAFF] font-medium">{st.displayName}</p>
                      <p className="text-xs text-[#8FA9C4]">{st.email}</p>
                    </td>
                    <td className="py-3 px-3 text-xs text-[#8FA9C4]">{st.learningLevel}</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-[#F5FAFF]">
                      {st.topicsCompleted}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-[#F5FAFF]">
                      {st.totalHours}
                    </td>
                    <td className="py-3 pl-3 text-right font-mono tabular-nums font-semibold">
                      <span className={st.needsSupport ? 'text-amber-300' : 'text-[#00E5FF]'}>
                        {st.avgScore !== null ? `${st.avgScore}%` : '—'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Create Class */}
        <form onSubmit={handleCreateClass} className="glass-panel rounded-2xl p-6 space-y-4">
          <div className="flex items-center gap-2 text-[#00E5FF]">
            <Plus size={18} />
            <h2 className="font-display text-lg font-semibold text-[#F5FAFF]">Create Cohort Class</h2>
          </div>
          <input
            type="text"
            required
            value={className}
            onChange={(e) => setClassName(e.target.value)}
            placeholder="e.g., B.Tech CS AI Lab — Batch A"
            className="w-full px-3.5 py-2.5 rounded-lg bg-[#050B16] border border-[#00E5FF]/20 text-sm text-[#F5FAFF] focus:outline-none focus:border-[#00E5FF]"
          />
          <select
            value={classSubjectId}
            onChange={(e) => setClassSubjectId(Number(e.target.value))}
            className="w-full px-3.5 py-2.5 rounded-lg bg-[#050B16] border border-[#00E5FF]/20 text-sm text-[#F5FAFF] focus:outline-none focus:border-[#00E5FF]"
          >
            {data.subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={classDesc}
            onChange={(e) => setClassDesc(e.target.value)}
            placeholder="Short description (optional)"
            className="w-full px-3.5 py-2.5 rounded-lg bg-[#050B16] border border-[#00E5FF]/20 text-sm text-[#F5FAFF] focus:outline-none focus:border-[#00E5FF]"
          />
          <button
            type="submit"
            disabled={creatingClass}
            className="px-5 py-2.5 rounded-lg bg-[#00E5FF] text-[#050B16] text-sm font-semibold cursor-pointer disabled:opacity-60"
          >
            {creatingClass ? 'Creating...' : 'Create Class'}
          </button>

          {data.classes.length > 0 && (
            <div className="pt-4 border-t border-[#00E5FF]/12 space-y-2">
              {data.classes.map((c) => (
                <div key={c.id} className="flex items-center justify-between text-xs py-1.5">
                  <div>
                    <p className="text-[#F5FAFF] font-medium">{c.name}</p>
                    <p className="text-[#8FA9C4]">{c.subjectName}</p>
                  </div>
                  <span className="font-mono text-[#00E5FF]">{c.joinCode}</span>
                </div>
              ))}
            </div>
          )}
        </form>

        {/* Author Assessment */}
        <form onSubmit={handleCreateExam} className="glass-panel rounded-2xl p-6 space-y-3">
          <h2 className="font-display text-lg font-semibold text-[#F5FAFF]">Publish Custom Assessment</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              required
              minLength={3}
              value={examTitle}
              onChange={(e) => setExamTitle(e.target.value)}
              placeholder="Assessment title"
              className="px-3 py-2 rounded-lg bg-[#050B16] border border-[#00E5FF]/20 text-sm text-[#F5FAFF] focus:outline-none focus:border-[#00E5FF]"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={examSubjectId}
                onChange={(e) => setExamSubjectId(Number(e.target.value))}
                className="px-2.5 py-2 rounded-lg bg-[#050B16] border border-[#00E5FF]/20 text-xs text-[#F5FAFF]"
              >
                {data.subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <select
                value={examDifficulty}
                onChange={(e) =>
                  setExamDifficulty(e.target.value as 'Beginner' | 'Intermediate' | 'Advanced')
                }
                className="px-2.5 py-2 rounded-lg bg-[#050B16] border border-[#00E5FF]/20 text-xs text-[#F5FAFF]"
              >
                <option value="Beginner">Beginner</option>
                <option value="Intermediate">Intermediate</option>
                <option value="Advanced">Advanced</option>
              </select>
            </div>
          </div>
          <input
            type="text"
            required
            minLength={5}
            value={qText}
            onChange={(e) => setQText(e.target.value)}
            placeholder="Question prompt"
            className="w-full px-3 py-2 rounded-lg bg-[#050B16] border border-[#00E5FF]/20 text-sm text-[#F5FAFF]"
          />
          <div className="grid grid-cols-2 gap-2">
            <input required value={optA} onChange={(e) => setOptA(e.target.value)} placeholder="Option A" className="px-3 py-2 rounded-lg bg-[#050B16] border border-[#00E5FF]/20 text-xs text-[#F5FAFF]" />
            <input required value={optB} onChange={(e) => setOptB(e.target.value)} placeholder="Option B" className="px-3 py-2 rounded-lg bg-[#050B16] border border-[#00E5FF]/20 text-xs text-[#F5FAFF]" />
            <input required value={optC} onChange={(e) => setOptC(e.target.value)} placeholder="Option C" className="px-3 py-2 rounded-lg bg-[#050B16] border border-[#00E5FF]/20 text-xs text-[#F5FAFF]" />
            <input required value={optD} onChange={(e) => setOptD(e.target.value)} placeholder="Option D" className="px-3 py-2 rounded-lg bg-[#050B16] border border-[#00E5FF]/20 text-xs text-[#F5FAFF]" />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <select
              value={correctIdx}
              onChange={(e) => setCorrectIdx(Number(e.target.value))}
              className="px-2.5 py-2 rounded-lg bg-[#050B16] border border-[#00E5FF]/20 text-xs text-[#F5FAFF]"
            >
              <option value={0}>Correct: A</option>
              <option value={1}>Correct: B</option>
              <option value={2}>Correct: C</option>
              <option value={3}>Correct: D</option>
            </select>
            <input
              required
              minLength={3}
              value={qExp}
              onChange={(e) => setQExp(e.target.value)}
              placeholder="Explanation"
              className="col-span-2 px-3 py-2 rounded-lg bg-[#050B16] border border-[#00E5FF]/20 text-xs text-[#F5FAFF]"
            />
          </div>
          <button
            type="submit"
            disabled={creatingExam}
            className="px-5 py-2.5 rounded-lg bg-[#007BFF] text-[#F5FAFF] text-sm font-semibold cursor-pointer disabled:opacity-60"
          >
            {creatingExam ? 'Publishing...' : 'Publish Assessment'}
          </button>
        </form>
      </div>
    </div>
  );
}

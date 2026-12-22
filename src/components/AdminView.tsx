import { useEffect, useState, type FormEvent } from 'react';
import { Trash2 } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';

interface AdminOverview {
  stats: {
    totalUsers: number;
    students: number;
    teachers: number;
    admins: number;
    subjects: number;
    assessments: number;
    attempts: number;
    materials: number;
  };
  users: Array<{
    id: number;
    displayName: string;
    email: string;
    role: 'student' | 'teacher' | 'admin';
    learningLevel: string;
    createdAt: string;
  }>;
  subjects: Array<{
    id: number;
    name: string;
    category: string;
    difficulty: string;
  }>;
  assessments: Array<{
    id: number;
    title: string;
    subjectName: string;
    difficulty: string;
    totalQuestions: number;
  }>;
  inquiries: Array<{
    id: number;
    name: string;
    email: string;
    message: string;
    createdAt: string;
  }>;
}

export function AdminView() {
  const [data, setData] = useState<AdminOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [subjName, setSubjName] = useState('');
  const [subjCategory, setSubjCategory] = useState('Core Engineering');
  const [subjDifficulty, setSubjDifficulty] = useState<'Beginner' | 'Intermediate' | 'Advanced'>('Intermediate');
  const [subjDesc, setSubjDesc] = useState('');
  const [adding, setAdding] = useState(false);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch('/api/admin/overview');
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Admin access required.');
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load admin console.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleRoleChange = async (userId: number, role: 'student' | 'teacher' | 'admin') => {
    try {
      const res = await authFetch(`/api/admin/users/${userId}/role`, {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      });
      if (!res.ok) throw new Error('Role update failed.');
      setNotice('Updated user role permissions.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update role.');
    }
  };

  const handleAddSubject = async (e: FormEvent) => {
    e.preventDefault();
    setAdding(true);
    setError(null);
    try {
      const res = await authFetch('/api/admin/subjects', {
        method: 'POST',
        body: JSON.stringify({
          name: subjName,
          category: subjCategory,
          difficulty: subjDifficulty,
          description: subjDesc,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to add subject.');
      setSubjName('');
      setSubjDesc('');
      setNotice(`Added subject "${json.subject.name}".`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Subject creation failed.');
    } finally {
      setAdding(false);
    }
  };

  const handleDeleteAssessment = async (id: number) => {
    try {
      const res = await authFetch(`/api/admin/assessments/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Delete failed.');
      await load();
    } catch {
      setError('Could not remove assessment.');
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
          Admin Console
        </h1>
        <p className="text-sm text-[#8FA9C4] mt-1">
          Platform governance for users, roles, subjects, assessments, and institutional inquiries.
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

      {/* Stats Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: 'Total Users', value: data.stats.totalUsers, sub: `${data.stats.students} students · ${data.stats.teachers} teachers` },
          { label: 'Subjects', value: data.stats.subjects, sub: `${data.stats.materials} study notes` },
          { label: 'Assessments', value: data.stats.assessments, sub: `${data.stats.attempts} total attempts` },
          { label: 'Inquiries', value: data.inquiries.length, sub: 'Latest contact submissions' },
        ].map((item) => (
          <div key={item.label} className="glass-panel rounded-xl p-5">
            <p className="text-xs text-[#8FA9C4]">{item.label}</p>
            <p className="font-mono tabular-nums text-2xl font-semibold text-[#F5FAFF] mt-1">
              {item.value}
            </p>
            <p className="text-xs text-[#8FA9C4] mt-1">{item.sub}</p>
          </div>
        ))}
      </div>

      {/* User Management */}
      <section className="glass-panel rounded-2xl p-6 space-y-4">
        <h2 className="font-display text-lg font-semibold text-[#F5FAFF]">User & Role Management</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-[#8FA9C4] border-b border-[#00E5FF]/12">
                <th className="py-2 pr-4 font-medium">User</th>
                <th className="py-2 px-3 font-medium">Level</th>
                <th className="py-2 pl-3 font-medium text-right">Role</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#00E5FF]/8">
              {data.users.map((u) => (
                <tr key={u.id}>
                  <td className="py-3 pr-4">
                    <p className="text-[#F5FAFF] font-medium">{u.displayName}</p>
                    <p className="text-xs text-[#8FA9C4]">{u.email}</p>
                  </td>
                  <td className="py-3 px-3 text-xs text-[#8FA9C4]">{u.learningLevel}</td>
                  <td className="py-3 pl-3 text-right">
                    <select
                      value={u.role}
                      onChange={(e) =>
                        void handleRoleChange(u.id, e.target.value as 'student' | 'teacher' | 'admin')
                      }
                      className="px-2.5 py-1.5 rounded-md bg-[#050B16] border border-[#00E5FF]/25 text-xs text-[#F5FAFF]"
                    >
                      <option value="student">Student</option>
                      <option value="teacher">Teacher</option>
                      <option value="admin">Admin</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Subject Management */}
        <form onSubmit={handleAddSubject} className="glass-panel rounded-2xl p-6 space-y-3">
          <h2 className="font-display text-lg font-semibold text-[#F5FAFF]">Add Curriculum Subject</h2>
          <input
            type="text"
            required
            minLength={2}
            value={subjName}
            onChange={(e) => setSubjName(e.target.value)}
            placeholder="Subject name (e.g., Cybersecurity)"
            className="w-full px-3.5 py-2 rounded-lg bg-[#050B16] border border-[#00E5FF]/20 text-sm text-[#F5FAFF]"
          />
          <div className="grid grid-cols-2 gap-3">
            <input
              type="text"
              required
              value={subjCategory}
              onChange={(e) => setSubjCategory(e.target.value)}
              placeholder="Category"
              className="px-3.5 py-2 rounded-lg bg-[#050B16] border border-[#00E5FF]/20 text-sm text-[#F5FAFF]"
            />
            <select
              value={subjDifficulty}
              onChange={(e) =>
                setSubjDifficulty(e.target.value as 'Beginner' | 'Intermediate' | 'Advanced')
              }
              className="px-3 py-2 rounded-lg bg-[#050B16] border border-[#00E5FF]/20 text-sm text-[#F5FAFF]"
            >
              <option value="Beginner">Beginner</option>
              <option value="Intermediate">Intermediate</option>
              <option value="Advanced">Advanced</option>
            </select>
          </div>
          <textarea
            required
            minLength={10}
            rows={2}
            value={subjDesc}
            onChange={(e) => setSubjDesc(e.target.value)}
            placeholder="Concise curriculum description"
            className="w-full px-3.5 py-2 rounded-lg bg-[#050B16] border border-[#00E5FF]/20 text-sm text-[#F5FAFF] resize-none"
          />
          <button
            type="submit"
            disabled={adding}
            className="px-5 py-2 rounded-lg bg-[#00E5FF] text-[#050B16] text-sm font-semibold cursor-pointer disabled:opacity-60"
          >
            {adding ? 'Adding...' : 'Add Subject'}
          </button>
        </form>

        {/* Assessment Management */}
        <section className="glass-panel rounded-2xl p-6 space-y-3">
          <h2 className="font-display text-lg font-semibold text-[#F5FAFF]">Assessment Management</h2>
          <div className="divide-y divide-[#00E5FF]/10 max-h-64 overflow-y-auto">
            {data.assessments.map((a) => (
              <div key={a.id} className="py-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm text-[#F5FAFF] truncate">{a.title}</p>
                  <p className="text-xs text-[#8FA9C4]">
                    {a.subjectName} · {a.difficulty} · {a.totalQuestions} questions
                  </p>
                </div>
                <button
                  onClick={() => void handleDeleteAssessment(a.id)}
                  className="p-1.5 rounded-md text-[#8FA9C4] hover:text-red-300 hover:bg-red-500/10 cursor-pointer shrink-0"
                  title="Delete assessment"
                >
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Contact Inquiries */}
      {data.inquiries.length > 0 && (
        <section className="glass-panel rounded-2xl p-6 space-y-4">
          <h2 className="font-display text-lg font-semibold text-[#F5FAFF]">Contact Inquiries</h2>
          <div className="divide-y divide-[#00E5FF]/10">
            {data.inquiries.map((inq) => (
              <div key={inq.id} className="py-3 space-y-1">
                <p className="text-sm font-medium text-[#F5FAFF]">
                  {inq.name} <span className="text-xs text-[#8FA9C4]">· {inq.email}</span>
                </p>
                <p className="text-xs text-[#8FA9C4] leading-relaxed">{inq.message}</p>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

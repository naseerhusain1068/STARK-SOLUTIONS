import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  BookOpen,
  CheckCircle2,
  FileText,
  Send,
  Sparkles,
  Upload,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { StudyMaterialItem, SubjectFull, TopicItem } from '../types.ts';

interface LearningHubViewProps {
  onLaunchAssessment: (assessmentId: number) => void;
}

export function LearningHubView({ onLaunchAssessment }: LearningHubViewProps) {
  const [subjects, setSubjects] = useState<SubjectFull[]>([]);
  const [materials, setMaterials] = useState<StudyMaterialItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'subjects' | 'notes'>('subjects');
  const [selectedSubject, setSelectedSubject] = useState<SubjectFull | null>(null);
  const [selectedTopic, setSelectedTopic] = useState<TopicItem | null>(null);
  const [selectedMaterial, setSelectedMaterial] = useState<StudyMaterialItem | null>(null);

  // Progress / upload / AI states
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [savingTopic, setSavingTopic] = useState(false);

  const [uploading, setUploading] = useState(false);
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadSubjectId, setUploadSubjectId] = useState<string>('');
  const [noteQuestion, setNoteQuestion] = useState('');
  const [noteAnswer, setNoteAnswer] = useState<string | null>(null);
  const [noteBusy, setNoteBusy] = useState<'ask' | 'summarize' | 'quiz' | null>(null);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [cRes, mRes] = await Promise.all([
        authFetch('/api/curriculum'),
        authFetch('/api/materials'),
      ]);
      const cJson = await cRes.json();
      const mJson = await mRes.json();
      const sList = (cJson.subjects ?? []) as SubjectFull[];
      const mList = (mJson.materials ?? []) as StudyMaterialItem[];
      setSubjects(sList);
      setMaterials(mList);
      if (sList.length > 0) {
        const current = selectedSubject
          ? sList.find((x) => x.id === selectedSubject.id) ?? sList[0]
          : sList[0];
        setSelectedSubject(current);
        if (selectedTopic) {
          const updatedTopic = current.topics.find((t) => t.id === selectedTopic.id) ?? current.topics[0];
          setSelectedTopic(updatedTopic ?? null);
        } else {
          setSelectedTopic(current.topics[0] ?? null);
        }
      }
      if (mList.length > 0 && !selectedMaterial) {
        setSelectedMaterial(mList[0]);
      }
    } catch {
      setError('Unable to load learning hub resources.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const handleMarkTopic = async (status: 'in_progress' | 'completed') => {
    if (!selectedTopic || savingTopic) return;
    setSavingTopic(true);
    setError(null);
    setNotice(null);
    try {
      const res = await authFetch('/api/progress/topic', {
        method: 'POST',
        body: JSON.stringify({
          topicId: selectedTopic.id,
          status,
          minutesAdded: status === 'completed' ? selectedTopic.estimatedMinutes : 15,
        }),
      });
      if (!res.ok) throw new Error('Failed to save progress.');
      setNotice(
        status === 'completed'
          ? `Marked "${selectedTopic.title}" complete and updated your study path.`
          : `Saved reading progress for "${selectedTopic.title}".`,
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save progress.');
    } finally {
      setSavingTopic(false);
    }
  };

  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError(null);
    setNotice(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      if (uploadTitle.trim()) formData.append('title', uploadTitle.trim());
      if (uploadSubjectId) formData.append('subjectId', uploadSubjectId);

      const res = await authFetch('/api/materials/upload', {
        method: 'POST',
        body: formData,
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Upload failed.');
      setUploadTitle('');
      setNotice(`Analyzed and saved "${json.material.title}".`);
      setNoteAnswer(null);
      await loadAll();
      setSelectedMaterial({
        ...json.material,
        subjectName: subjects.find((s) => s.id === json.material.subjectId)?.name ?? 'General',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload document.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleAskNotes = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedMaterial || !noteQuestion.trim() || noteBusy) return;
    setNoteBusy('ask');
    setError(null);
    try {
      const res = await authFetch(`/api/materials/${selectedMaterial.id}/ask`, {
        method: 'POST',
        body: JSON.stringify({ question: noteQuestion.trim() }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Question failed.');
      setNoteAnswer(json.answer);
      setNoteQuestion('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to answer note question.');
    } finally {
      setNoteBusy(null);
    }
  };

  const handleSummarize = async () => {
    if (!selectedMaterial || noteBusy) return;
    setNoteBusy('summarize');
    setError(null);
    try {
      const res = await authFetch(`/api/materials/${selectedMaterial.id}/summarize`, {
        method: 'POST',
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Summary failed.');
      setSelectedMaterial({ ...selectedMaterial, summary: json.summary });
      setMaterials((prev) =>
        prev.map((m) => (m.id === selectedMaterial.id ? { ...m, summary: json.summary } : m)),
      );
      setNotice('Refreshed structured summary.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Summary generation failed.');
    } finally {
      setNoteBusy(null);
    }
  };

  const handleQuizFromNotes = async () => {
    if (!selectedMaterial || noteBusy) return;
    setNoteBusy('quiz');
    setError(null);
    try {
      const res = await authFetch(`/api/materials/${selectedMaterial.id}/quiz`, {
        method: 'POST',
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Quiz generation failed.');
      onLaunchAssessment(json.assessment.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not build quiz from notes.');
    } finally {
      setNoteBusy(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl lg:text-3xl font-semibold text-[#F5FAFF]">
            Learning Hub
          </h1>
          <p className="text-sm text-[#8FA9C4] mt-1">
            Explore structured subjects, track chapter mastery, and analyze uploaded PDF or text notes with AI.
          </p>
        </div>

        <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#0B1424] border border-[#00E5FF]/15 shrink-0">
          <button
            onClick={() => setActiveTab('subjects')}
            className={`px-4 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'subjects'
                ? 'bg-[#00E5FF] text-[#050B16]'
                : 'text-[#8FA9C4] hover:text-[#F5FAFF]'
            }`}
          >
            Subjects & Chapters
          </button>
          <button
            onClick={() => setActiveTab('notes')}
            className={`px-4 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'notes'
                ? 'bg-[#00E5FF] text-[#050B16]'
                : 'text-[#8FA9C4] hover:text-[#F5FAFF]'
            }`}
          >
            PDF & Note Lab
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-lg bg-red-500/10 border border-red-400/35 text-sm text-red-200">
          {error}
        </div>
      )}
      {notice && (
        <div className="p-3.5 rounded-lg bg-emerald-500/10 border border-emerald-400/35 text-sm text-emerald-200">
          {notice}
        </div>
      )}

      {loading ? (
        <div className="h-80 rounded-2xl bg-[#0B1424] animate-pulse" />
      ) : activeTab === 'subjects' ? (
        <div className="space-y-6">
          {/* Subject selector grid */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
            {subjects.map((s) => {
              const active = selectedSubject?.id === s.id;
              const completed = s.topics.filter((t) => t.progress.status === 'completed').length;
              return (
                <button
                  key={s.id}
                  onClick={() => {
                    setSelectedSubject(s);
                    setSelectedTopic(s.topics[0] ?? null);
                  }}
                  className={`p-4 rounded-xl text-left border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#00E5FF]/12 border-[#00E5FF] text-[#F5FAFF]'
                      : 'glass-panel border-[#00E5FF]/12 text-[#8FA9C4] hover:border-[#00E5FF]/40'
                  }`}
                >
                  <p className="text-sm font-semibold truncate">{s.name}</p>
                  <p className="text-xs font-mono tabular-nums mt-1 text-[#8FA9C4]">
                    {completed}/{s.topics.length} done
                  </p>
                </button>
              );
            })}
          </div>

          {selectedSubject && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Chapter list */}
              <div className="lg:col-span-4 space-y-4">
                {selectedSubject.imageUrl && (
                  <div className="rounded-xl overflow-hidden border border-[#00E5FF]/20 aspect-[4/3] bg-[#0B1424]">
                    <img
                      src={selectedSubject.imageUrl}
                      alt={`${selectedSubject.name} visualization`}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}
                <div className="glass-panel rounded-2xl p-5 space-y-3">
                  <div>
                    <h2 className="font-display text-lg font-semibold text-[#F5FAFF]">
                      {selectedSubject.name}
                    </h2>
                    <p className="text-xs text-[#8FA9C4] mt-1">{selectedSubject.description}</p>
                  </div>
                  <div className="space-y-2 pt-2">
                    {selectedSubject.topics.map((t) => {
                      const active = selectedTopic?.id === t.id;
                      const done = t.progress.status === 'completed';
                      return (
                        <button
                          key={t.id}
                          onClick={() => setSelectedTopic(t)}
                          className={`w-full text-left p-3 rounded-lg border transition-colors flex items-start justify-between gap-2 cursor-pointer ${
                            active
                              ? 'border-[#00E5FF] bg-[#00E5FF]/10'
                              : 'border-[#00E5FF]/10 bg-[#050B16]/60 hover:border-[#00E5FF]/35'
                          }`}
                        >
                          <div>
                            <p className="text-xs font-semibold text-[#F5FAFF]">{t.title}</p>
                            <p className="text-[11px] text-[#8FA9C4] mt-0.5">
                              {t.difficulty} · {t.estimatedMinutes} min
                            </p>
                          </div>
                          {done && <CheckCircle2 size={15} className="text-emerald-300 shrink-0 mt-0.5" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Chapter Reader */}
              <div className="lg:col-span-8 glass-panel rounded-2xl p-6 lg:p-8 flex flex-col justify-between gap-6">
                {selectedTopic ? (
                  <>
                    <div className="space-y-4">
                      <div className="flex items-center gap-2 text-xs text-[#00E5FF]">
                        <BookOpen size={15} />
                        <span>
                          Chapter {selectedTopic.orderIndex} · {selectedTopic.difficulty} ·{' '}
                          {selectedTopic.estimatedMinutes} min
                        </span>
                      </div>
                      <h2 className="font-display text-2xl lg:text-3xl font-semibold text-[#F5FAFF]">
                        {selectedTopic.title}
                      </h2>
                      <p className="text-sm text-[#8FA9C4]">{selectedTopic.description}</p>
                      <div className="pt-4 border-t border-[#00E5FF]/12 text-[#F5FAFF]/90 text-[15px] leading-relaxed whitespace-pre-wrap max-w-[68ch]">
                        {selectedTopic.content}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-4 pt-5 border-t border-[#00E5FF]/12">
                      <p className="text-xs text-[#8FA9C4]">
                        Status:{' '}
                        <span className="text-[#F5FAFF] font-medium capitalize">
                          {selectedTopic.progress.status.replace('_', ' ')}
                        </span>
                      </p>
                      <div className="flex items-center gap-3">
                        <button
                          onClick={() => void handleMarkTopic('in_progress')}
                          disabled={savingTopic}
                          className="px-4 py-2 rounded-lg border border-[#00E5FF]/30 text-xs font-medium text-[#F5FAFF] hover:bg-[#00E5FF]/10 cursor-pointer disabled:opacity-50"
                        >
                          Log 15 Min Study
                        </button>
                        <button
                          onClick={() => void handleMarkTopic('completed')}
                          disabled={savingTopic}
                          className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-[#00E5FF] text-[#050B16] text-xs font-semibold hover:bg-[#49EEFF] cursor-pointer disabled:opacity-50"
                        >
                          <CheckCircle2 size={14} />
                          Mark Chapter Complete
                        </button>
                      </div>
                    </div>
                  </>
                ) : (
                  <p className="text-sm text-[#8FA9C4]">Select a topic to begin reading.</p>
                )}
              </div>
            </div>
          )}
        </div>
      ) : (
        /* PDF & Notes Lab */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <aside className="lg:col-span-4 space-y-4">
            <div className="glass-panel rounded-2xl p-5 space-y-3">
              <h2 className="font-display text-base font-semibold text-[#F5FAFF]">Upload Study Notes</h2>
              <p className="text-xs text-[#8FA9C4]">
                PDF, TXT, or Markdown up to 10 MB. Content is extracted and summarized automatically.
              </p>
              <input
                type="text"
                value={uploadTitle}
                onChange={(e) => setUploadTitle(e.target.value)}
                placeholder="Optional note title"
                className="w-full px-3 py-2 rounded-lg bg-[#050B16] border border-[#00E5FF]/20 text-xs text-[#F5FAFF] focus:outline-none focus:border-[#00E5FF]"
              />
              <select
                value={uploadSubjectId}
                onChange={(e) => setUploadSubjectId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#050B16] border border-[#00E5FF]/20 text-xs text-[#F5FAFF] focus:outline-none focus:border-[#00E5FF]"
              >
                <option value="">General Subject</option>
                {subjects.map((s) => (
                  <option key={s.id} value={String(s.id)}>
                    {s.name}
                  </option>
                ))}
              </select>
              <label className="flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-[#00E5FF] text-[#050B16] text-xs font-semibold cursor-pointer hover:bg-[#49EEFF] transition-colors">
                <Upload size={14} />
                {uploading ? 'Analyzing document...' : 'Select File & Analyze'}
                <input
                  type="file"
                  accept=".pdf,.txt,.md,application/pdf,text/plain,text/markdown"
                  className="hidden"
                  onChange={handleFileUpload}
                  disabled={uploading}
                />
              </label>
            </div>

            <div className="glass-panel rounded-2xl p-5 space-y-2.5">
              <h3 className="text-xs font-medium text-[#8FA9C4]">Saved Materials ({materials.length})</h3>
              <div className="space-y-2 max-h-[360px] overflow-y-auto">
                {materials.map((m) => (
                  <button
                    key={m.id}
                    onClick={() => {
                      setSelectedMaterial(m);
                      setNoteAnswer(null);
                    }}
                    className={`w-full text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                      selectedMaterial?.id === m.id
                        ? 'border-[#00E5FF] bg-[#00E5FF]/10'
                        : 'border-[#00E5FF]/12 bg-[#050B16]/60 hover:border-[#00E5FF]/35'
                    }`}
                  >
                    <p className="text-xs font-semibold text-[#F5FAFF] truncate">{m.title}</p>
                    <p className="text-[11px] text-[#8FA9C4] mt-0.5 font-mono tabular-nums">
                      {m.subjectName} · {m.wordCount} words
                    </p>
                  </button>
                ))}
              </div>
            </div>
          </aside>

          <section className="lg:col-span-8 glass-panel rounded-2xl p-6 space-y-6">
            {selectedMaterial ? (
              <>
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#00E5FF]/12 pb-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-xs text-[#00E5FF]">
                      <FileText size={14} />
                      <span>{selectedMaterial.fileName} · {selectedMaterial.subjectName}</span>
                    </div>
                    <h2 className="font-display text-xl font-semibold text-[#F5FAFF]">
                      {selectedMaterial.title}
                    </h2>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={() => void handleSummarize()}
                      disabled={noteBusy !== null}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#00E5FF]/30 text-xs font-medium text-[#F5FAFF] hover:bg-[#00E5FF]/10 cursor-pointer disabled:opacity-50"
                    >
                      <Sparkles size={13} />
                      {noteBusy === 'summarize' ? 'Summarizing...' : 'Refresh Summary'}
                    </button>
                    <button
                      onClick={() => void handleQuizFromNotes()}
                      disabled={noteBusy !== null}
                      className="px-3.5 py-2 rounded-lg bg-[#00E5FF] text-[#050B16] text-xs font-semibold hover:bg-[#49EEFF] cursor-pointer disabled:opacity-50"
                    >
                      {noteBusy === 'quiz' ? 'Generating...' : 'Generate Practice Quiz'}
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  <h3 className="text-xs font-medium text-[#00E5FF]">Executive Summary</h3>
                  <div className="p-4 rounded-xl bg-[#050B16]/75 border border-[#00E5FF]/15 text-sm text-[#F5FAFF] leading-relaxed whitespace-pre-wrap">
                    {selectedMaterial.summary || 'No summary generated yet.'}
                  </div>
                </div>

                <div className="space-y-3">
                  <h3 className="text-xs font-medium text-[#00E5FF]">Ask Questions About These Notes</h3>
                  <form onSubmit={handleAskNotes} className="flex items-center gap-3">
                    <input
                      type="text"
                      value={noteQuestion}
                      onChange={(e) => setNoteQuestion(e.target.value)}
                      placeholder="Ask about definitions, formulas, or exam takeaways in this file..."
                      className="flex-1 px-4 py-2.5 rounded-lg bg-[#050B16] border border-[#00E5FF]/20 text-sm text-[#F5FAFF] focus:outline-none focus:border-[#00E5FF]"
                    />
                    <button
                      type="submit"
                      disabled={noteBusy !== null || !noteQuestion.trim()}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#007BFF] text-[#F5FAFF] text-sm font-medium hover:bg-[#238CFF] cursor-pointer disabled:opacity-50"
                    >
                      <Send size={14} />
                      {noteBusy === 'ask' ? 'Thinking...' : 'Ask'}
                    </button>
                  </form>
                  {noteAnswer && (
                    <div className="p-4 rounded-xl bg-[#007BFF]/12 border border-[#00E5FF]/25 text-sm text-[#F5FAFF] leading-relaxed whitespace-pre-wrap">
                      {noteAnswer}
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <h3 className="text-xs font-medium text-[#8FA9C4]">Extracted Source Notes</h3>
                  <div className="p-4 rounded-xl bg-[#050B16]/50 border border-[#00E5FF]/10 text-xs text-[#8FA9C4] leading-relaxed max-h-48 overflow-y-auto whitespace-pre-wrap">
                    {selectedMaterial.extractedText || 'No text extracted.'}
                  </div>
                </div>
              </>
            ) : (
              <div className="py-16 text-center text-sm text-[#8FA9C4]">
                Upload a PDF or select a study material to ask questions and create practice quizzes.
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

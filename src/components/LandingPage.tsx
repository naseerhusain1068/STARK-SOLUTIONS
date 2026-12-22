import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  Brain,
  CheckCircle2,
  ChevronRight,
  LineChart,
  Mic,
  FileText,
  ShieldCheck,
  Target,
  Menu,
  X,
} from 'lucide-react';
import { HoloCore, ParticleField } from './HoloCore.tsx';

interface CatalogSubject {
  id: number;
  name: string;
  category: string;
  difficulty: string;
  description: string;
  imageUrl: string;
  topicsCount: number;
  coursesCount: number;
}

interface LandingPageProps {
  onAuthenticate: () => Promise<void>;
  onRetrySync?: () => void;
  onRedirectAuthenticate?: () => Promise<void>;
  onResetSession?: () => void;
  authError: string | null;
  authBusy: boolean;
}

const HERO_IMAGE = '/src/assets/images/stark_ai_core_hero_1797962451930.jpg';
const LAB_IMAGE = '/src/assets/images/stark_neural_lab_1797962451488.jpg';

export function LandingPage({
  onAuthenticate,
  onRetrySync,
  onRedirectAuthenticate,
  onResetSession,
  authError,
  authBusy,
}: LandingPageProps) {
  const [subjects, setSubjects] = useState<CatalogSubject[]>([]);
  const [stats, setStats] = useState({ subjects: 6, topics: 15, courses: 6, assessments: 6 });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Contact form state
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [contactState, setContactState] = useState<'idle' | 'submitting' | 'sent' | 'error'>('idle');
  const [contactFeedback, setContactFeedback] = useState('');

  useEffect(() => {
    fetch('/api/public/catalog')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.subjects) setSubjects(data.subjects);
        if (data?.stats) setStats(data.stats);
      })
      .catch(() => {
        // Non-critical public preview
      });
  }, []);

  const handleContactSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setContactState('submitting');
    setContactFeedback('');
    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, message }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not send message.');
      setContactState('sent');
      setContactFeedback(json.message);
      setName('');
      setEmail('');
      setMessage('');
    } catch (err) {
      setContactState('error');
      setContactFeedback(err instanceof Error ? err.message : 'Unable to send inquiry.');
    }
  };

  return (
    <div id="home" className="relative min-h-screen bg-[#050B16] text-[#F5FAFF]">
      <ParticleField />

      {/* Top Bar Contract: Brand wordmark — 5 nav links — 1 primary CTA */}
      <header className="sticky top-0 z-40 bg-[#050B16]/80 backdrop-blur-xl border-b border-[#00E5FF]/12">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#home"
            className="font-display text-lg font-semibold tracking-[0.1em] text-[#F5FAFF] whitespace-nowrap shrink-0"
          >
            STARK SOLUTIONS
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#8FA9C4]">
            <a href="#home" className="hover:text-[#F5FAFF] transition-colors whitespace-nowrap shrink-0">
              Home
            </a>
            <a href="#about" className="hover:text-[#F5FAFF] transition-colors whitespace-nowrap shrink-0">
              About
            </a>
            <a href="#features" className="hover:text-[#F5FAFF] transition-colors whitespace-nowrap shrink-0">
              Features
            </a>
            <a href="#studyai" className="hover:text-[#F5FAFF] transition-colors whitespace-nowrap shrink-0">
              StudyAI
            </a>
            <a href="#contact" className="hover:text-[#F5FAFF] transition-colors whitespace-nowrap shrink-0">
              Contact
            </a>
          </nav>

          <div className="hidden md:flex items-center gap-4 shrink-0">
            <button
              onClick={onAuthenticate}
              disabled={authBusy}
              className="px-5 py-2 rounded-lg text-sm font-semibold bg-[#00E5FF] text-[#050B16] hover:bg-[#3CEBFF] transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer"
            >
              {authBusy ? 'Signing in...' : 'Get Started'}
            </button>
          </div>

          <button
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="md:hidden p-2 text-[#F5FAFF] rounded-lg border border-[#00E5FF]/20"
            aria-label="Toggle navigation menu"
          >
            {mobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>

        {mobileMenuOpen && (
          <div className="md:hidden bg-[#0B1424] border-b border-[#00E5FF]/15 px-6 py-4 space-y-3">
            {['Home', 'About', 'Features', 'StudyAI', 'Contact'].map((label) => (
              <a
                key={label}
                href={`#${label.toLowerCase()}`}
                onClick={() => setMobileMenuOpen(false)}
                className="block py-1.5 text-sm text-[#8FA9C4] hover:text-[#F5FAFF]"
              >
                {label}
              </a>
            ))}
            <button
              onClick={() => {
                setMobileMenuOpen(false);
                void onAuthenticate();
              }}
              disabled={authBusy}
              className="w-full py-2.5 rounded-lg bg-[#00E5FF] text-[#050B16] font-semibold text-sm"
            >
              {authBusy ? 'Signing in...' : 'Get Started'}
            </button>
          </div>
        )}
      </header>

      <main className="relative z-10">
        {/* Hero Section */}
        <section className="max-w-7xl mx-auto px-6 pt-16 pb-20 lg:pt-24 lg:pb-28">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center space-y-7">
              <p className="text-sm font-medium tracking-[0.08em] text-[#00E5FF]">
                StudyAI · Personalized Learning & Assessment Ecosystem
              </p>

              <h1
                className="font-display font-bold tracking-tight text-[#F5FAFF] leading-[1.05]"
                style={{ fontSize: 'clamp(2.45rem, 4.4vw, 4rem)', textWrap: 'balance' }}
              >
                The Future of Learning Is Intelligent.
              </h1>

              <p className="text-base lg:text-lg text-[#8FA9C4] leading-relaxed max-w-xl">
                Experience personalized education powered by artificial intelligence. Analyze academic performance in real time, adapt exam difficulty automatically, and learn faster with your personal voice-enabled tutor.
              </p>

              {authError && (
                <div className="p-4 rounded-lg border border-red-400/40 bg-red-500/10 text-sm text-red-200 space-y-3">
                  <p>{authError}</p>
                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    {onRetrySync && (
                      <button
                        type="button"
                        onClick={onRetrySync}
                        disabled={authBusy}
                        className="px-3 py-1.5 rounded-md bg-red-400/20 border border-red-300/40 text-red-100 hover:bg-red-400/30 cursor-pointer disabled:opacity-50"
                      >
                        Retry Sync
                      </button>
                    )}
                    {onRedirectAuthenticate && authError.toLowerCase().includes('popup') && (
                      <button
                        type="button"
                        onClick={() => void onRedirectAuthenticate()}
                        disabled={authBusy}
                        className="px-3 py-1.5 rounded-md bg-[#00E5FF]/20 border border-[#00E5FF]/40 text-[#F5FAFF] hover:bg-[#00E5FF]/30 cursor-pointer disabled:opacity-50"
                      >
                        Use Redirect Sign-In
                      </button>
                    )}
                    {onResetSession && (
                      <button
                        type="button"
                        onClick={onResetSession}
                        className="px-3 py-1.5 rounded-md text-[#8FA9C4] hover:text-[#F5FAFF] cursor-pointer"
                      >
                        Sign Out
                      </button>
                    )}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-4 pt-2">
                <button
                  onClick={onAuthenticate}
                  disabled={authBusy}
                  className="inline-flex items-center gap-2.5 px-6 py-3 rounded-lg bg-[#00E5FF] text-[#050B16] font-semibold text-sm hover:bg-[#40ECFF] transition-colors shadow-[0_0_28px_rgba(0,229,255,0.28)] cursor-pointer disabled:opacity-60 whitespace-nowrap"
                >
                  {authBusy ? 'Connecting...' : 'Open StudyAI Workspace'}
                  <ArrowRight size={17} />
                </button>
                <a
                  href="#features"
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-lg border border-[#00E5FF]/35 text-[#F5FAFF] text-sm font-medium hover:border-[#00E5FF] hover:bg-[#00E5FF]/10 transition-colors whitespace-nowrap"
                >
                  Explore Technology
                </a>
              </div>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-3 text-xs text-[#8FA9C4]">
                <span>Adaptive Examinations</span>
                <span aria-hidden="true">·</span>
                <span>Voice & Text AI Tutor</span>
                <span aria-hidden="true">·</span>
                <span>PDF Note Intelligence</span>
              </div>
            </div>

            <div className="lg:col-span-6 relative flex items-center">
              <div className="relative w-full h-[360px] lg:h-[460px] rounded-2xl overflow-hidden border border-[#00E5FF]/25 bg-[#0B1424]">
                <img
                  src={HERO_IMAGE}
                  alt="Holographic artificial intelligence core suspended in a dark research laboratory"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover opacity-85"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#050B16] via-[#050B16]/25 to-transparent" />
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                  <HoloCore size={190} activeState="idle" className="opacity-85" />
                </div>
                <div className="absolute bottom-5 left-5 right-5 flex items-end justify-between gap-4">
                  <div>
                    <p className="text-xs text-[#00E5FF] font-medium">Adaptive Curriculum Core</p>
                    <p className="text-sm text-[#F5FAFF] font-medium mt-0.5">
                      Real-time mastery modeling across {stats.subjects} core disciplines
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* 4-column quantified overview strip */}
          <div className="mt-14 grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: 'Core Disciplines', value: String(stats.subjects), sub: 'Engineering, AI & Math' },
              { label: 'Learning Modules', value: String(stats.topics), sub: 'Structured progressive lessons' },
              { label: 'Adaptive Exams', value: String(stats.assessments), sub: 'Plus on-demand AI quizzes' },
              { label: 'Workspace Roles', value: '3', sub: 'Student, Teacher & Admin' },
            ].map((item) => (
              <div key={item.label} className="glass-panel rounded-xl p-5">
                <p className="font-mono tabular-nums text-2xl font-semibold text-[#F5FAFF]">{item.value}</p>
                <p className="text-sm font-medium text-[#00E5FF] mt-1">{item.label}</p>
                <p className="text-xs text-[#8FA9C4] mt-1">{item.sub}</p>
              </div>
            ))}
          </div>
        </section>

        {/* About Section */}
        <section id="about" className="max-w-7xl mx-auto px-6 py-20 border-t border-[#00E5FF]/10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-stretch">
            <div className="lg:col-span-6 relative rounded-2xl overflow-hidden border border-[#00E5FF]/20 min-h-[300px]">
              <img
                src={LAB_IMAGE}
                alt="Advanced glass technology command laboratory displaying neural network projections"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-tr from-[#050B16]/85 via-transparent to-transparent" />
            </div>
            <div className="lg:col-span-6 flex flex-col justify-center space-y-5">
              <p className="text-sm font-medium text-[#00E5FF]">About STARK SOLUTIONS</p>
              <h2 className="font-display text-3xl lg:text-4xl font-semibold tracking-tight text-[#F5FAFF]" style={{ textWrap: 'balance' }}>
                Built like an operating system for deep mastery.
              </h2>
              <p className="text-[#8FA9C4] leading-relaxed">
                Traditional learning portals deliver the same static syllabus to every student. StudyAI analyzes every assessment response, identifies specific conceptual gaps, and dynamically calibrates study paths, difficulty tiers, and revision material for each learner.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3">
                <div className="p-4 rounded-xl border border-[#00E5FF]/15 bg-[#0B1424]/70">
                  <p className="text-sm font-semibold text-[#F5FAFF]">For Students</p>
                  <p className="text-xs text-[#8FA9C4] mt-1.5 leading-relaxed">
                    Guided paths, timed adaptive exams, PDF Q&A, voice-enabled tutoring, and ML score forecasting.
                  </p>
                </div>
                <div className="p-4 rounded-xl border border-[#00E5FF]/15 bg-[#0B1424]/70">
                  <p className="text-sm font-semibold text-[#F5FAFF]">For Educators</p>
                  <p className="text-xs text-[#8FA9C4] mt-1.5 leading-relaxed">
                    Class cohorts with join codes, custom assessment authoring, and early-warning student analytics.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Features Asymmetric Bento Grid */}
        <section id="features" className="max-w-7xl mx-auto px-6 py-20 border-t border-[#00E5FF]/10">
          <div className="max-w-2xl mb-12 space-y-3">
            <p className="text-sm font-medium text-[#00E5FF]">Platform Capabilities</p>
            <h2 className="font-display text-3xl lg:text-4xl font-semibold tracking-tight text-[#F5FAFF]" style={{ textWrap: 'balance' }}>
              Six integrated intelligence modules in one workspace.
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            <article className="glass-panel glass-panel-hover rounded-2xl p-6 lg:col-span-2 flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-3 text-[#00E5FF] mb-4">
                  <Brain size={22} />
                  <span className="text-sm font-medium">01. STARK AI Personal Tutor</span>
                </div>
                <h3 className="font-display text-xl font-semibold text-[#F5FAFF]">
                  Conversational explanations, worked examples, and voice interaction.
                </h3>
                <p className="text-sm text-[#8FA9C4] mt-2.5 leading-relaxed max-w-2xl">
                  Ask technical questions via text or microphone, receive clear spoken explanations, generate targeted practice quizzes on demand, and prepare for exams using context-aware conversation history grounded in your weak topics.
                </p>
              </div>
              <div className="flex items-center gap-5 text-xs text-[#8FA9C4] pt-6">
                <span className="inline-flex items-center gap-1.5"><Mic size={14} className="text-[#00E5FF]" /> Speech Input & Output</span>
                <span aria-hidden="true">·</span>
                <span>Context-Aware Tutoring</span>
              </div>
            </article>

            <article className="glass-panel glass-panel-hover rounded-2xl p-6">
              <div className="flex items-center gap-3 text-[#00E5FF] mb-4">
                <Target size={22} />
                <span className="text-sm font-medium">02. Adaptive Assessments</span>
              </div>
              <h3 className="font-display text-lg font-semibold text-[#F5FAFF]">
                Timed exams that shift difficulty dynamically.
              </h3>
              <p className="text-sm text-[#8FA9C4] mt-2.5 leading-relaxed">
                Auto-graded MCQs with instant explanations, countdown timers, weakness detection, and on-demand AI quiz generation.
              </p>
            </article>

            <article className="glass-panel glass-panel-hover rounded-2xl p-6">
              <div className="flex items-center gap-3 text-[#00E5FF] mb-4">
                <LineChart size={22} />
                <span className="text-sm font-medium">03. Predictive Analytics</span>
              </div>
              <h3 className="font-display text-lg font-semibold text-[#F5FAFF]">
                Regression-based score forecasting.
              </h3>
              <p className="text-sm text-[#8FA9C4] mt-2.5 leading-relaxed">
                Interactive Chart.js visualizations tracking weekly consistency, subject mastery, and weighted linear regression trend bands.
              </p>
            </article>

            <article className="glass-panel glass-panel-hover rounded-2xl p-6">
              <div className="flex items-center gap-3 text-[#00E5FF] mb-4">
                <FileText size={22} />
                <span className="text-sm font-medium">04. PDF Note Intelligence</span>
              </div>
              <h3 className="font-display text-lg font-semibold text-[#F5FAFF]">
                Upload lecture PDFs and turn them into quizzes.
              </h3>
              <p className="text-sm text-[#8FA9C4] mt-2.5 leading-relaxed">
                Extract core concepts from PDF or text notes, ask follow-up questions, generate revision summaries, and build quizzes from your files.
              </p>
            </article>

            <article className="glass-panel glass-panel-hover rounded-2xl p-6">
              <div className="flex items-center gap-3 text-[#00E5FF] mb-4">
                <ShieldCheck size={22} />
                <span className="text-sm font-medium">05. Educator & Admin Controls</span>
              </div>
              <h3 className="font-display text-lg font-semibold text-[#F5FAFF]">
                Full role-based institutional governance.
              </h3>
              <p className="text-sm text-[#8FA9C4] mt-2.5 leading-relaxed">
                Manage student cohorts, spot struggling learners early, publish custom assessments, and control platform roles and subjects.
              </p>
            </article>
          </div>
        </section>

        {/* StudyAI Subjects Preview */}
        <section id="studyai" className="max-w-7xl mx-auto px-6 py-20 border-t border-[#00E5FF]/10">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
            <div className="space-y-2">
              <p className="text-sm font-medium text-[#00E5FF]">StudyAI Curriculum</p>
              <h2 className="font-display text-3xl lg:text-4xl font-semibold tracking-tight text-[#F5FAFF]">
                Six structured tracks ready to explore.
              </h2>
            </div>
            <button
              onClick={onAuthenticate}
              disabled={authBusy}
              className="inline-flex items-center gap-2 text-sm font-semibold text-[#00E5FF] hover:text-[#5EF0FF] cursor-pointer whitespace-nowrap"
            >
              Sign in to enter Learning Hub
              <ChevronRight size={16} />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {subjects.map((subj) => (
              <div
                key={subj.id}
                onClick={onAuthenticate}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') void onAuthenticate();
                }}
                className="glass-panel glass-panel-hover rounded-xl p-6 flex flex-col justify-between cursor-pointer text-left"
              >
                <div>
                  <p className="text-xs text-[#8FA9C4]">
                    {subj.category} <span aria-hidden="true">·</span> {subj.difficulty}
                  </p>
                  <h3 className="font-display text-xl font-semibold text-[#F5FAFF] mt-2">
                    {subj.name}
                  </h3>
                  <p className="text-sm text-[#8FA9C4] mt-2 leading-relaxed">
                    {subj.description}
                  </p>
                </div>
                <p className="text-xs text-[#00E5FF] font-medium mt-5 font-mono tabular-nums">
                  {subj.topicsCount} topics · {subj.coursesCount} track
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Contact Section */}
        <section id="contact" className="max-w-7xl mx-auto px-6 py-20 border-t border-[#00E5FF]/10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12">
            <div className="lg:col-span-5 space-y-4">
              <p className="text-sm font-medium text-[#00E5FF]">Contact</p>
              <h2 className="font-display text-3xl font-semibold text-[#F5FAFF]">
                Deploy StudyAI for your cohort or institution.
              </h2>
              <p className="text-[#8FA9C4] leading-relaxed">
                Questions about personalized learning tracks, faculty onboarding, or academic partnerships? Send us a message and it will be logged directly for our administrators.
              </p>
              <p className="text-sm text-[#F5FAFF] font-medium pt-4">
                “Your Intelligence. Your Learning. Your Future.”
              </p>
            </div>

            <form
              onSubmit={handleContactSubmit}
              className="lg:col-span-7 glass-panel rounded-2xl p-6 lg:p-8 space-y-5"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <label className="block space-y-2">
                  <span className="text-xs font-medium text-[#8FA9C4]">Full Name</span>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Aria Patel"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#050B16] border border-[#00E5FF]/20 text-sm text-[#F5FAFF] placeholder:text-[#8FA9C4]/50 focus:outline-none focus:border-[#00E5FF]"
                  />
                </label>
                <label className="block space-y-2">
                  <span className="text-xs font-medium text-[#8FA9C4]">Email Address</span>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="aria@university.edu"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#050B16] border border-[#00E5FF]/20 text-sm text-[#F5FAFF] placeholder:text-[#8FA9C4]/50 focus:outline-none focus:border-[#00E5FF]"
                  />
                </label>
              </div>
              <label className="block space-y-2">
                <span className="text-xs font-medium text-[#8FA9C4]">Message</span>
                <textarea
                  required
                  minLength={10}
                  rows={4}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Tell us about your learning goals or classroom requirements..."
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#050B16] border border-[#00E5FF]/20 text-sm text-[#F5FAFF] placeholder:text-[#8FA9C4]/50 focus:outline-none focus:border-[#00E5FF] resize-none"
                />
              </label>

              {contactFeedback && (
                <div
                  className={`flex items-center gap-2 text-sm ${
                    contactState === 'sent' ? 'text-emerald-300' : 'text-red-300'
                  }`}
                >
                  {contactState === 'sent' && <CheckCircle2 size={16} />}
                  <span>{contactFeedback}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={contactState === 'submitting'}
                className="px-6 py-2.5 rounded-lg bg-[#00E5FF] text-[#050B16] text-sm font-semibold hover:bg-[#3CEBFF] transition-colors disabled:opacity-60 cursor-pointer"
              >
                {contactState === 'submitting' ? 'Sending...' : 'Send Message'}
              </button>
            </form>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="relative z-10 border-t border-[#00E5FF]/12 bg-[#050B16]">
        <div className="max-w-7xl mx-auto px-6 py-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div>
            <p className="font-display font-semibold tracking-[0.12em] text-[#F5FAFF]">
              STARK SOLUTIONS
            </p>
            <p className="text-xs text-[#8FA9C4] mt-1">
              We don&apos;t just teach. We evolve intelligence.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-6 text-xs text-[#8FA9C4]">
            <a href="#about" className="hover:text-[#F5FAFF]">About</a>
            <a href="#features" className="hover:text-[#F5FAFF]">Features</a>
            <a href="#studyai" className="hover:text-[#F5FAFF]">StudyAI</a>
            <a href="#contact" className="hover:text-[#F5FAFF]">Contact</a>
            <span className="text-[#8FA9C4]/70">© {new Date().getFullYear()} STARK SOLUTIONS</span>
          </div>
        </div>
      </footer>
    </div>
  );
}

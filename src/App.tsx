import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  LineElement,
  PointElement,
  Filler,
  Tooltip,
  Legend,
} from 'chart.js';
import { getRedirectResult, onAuthStateChanged } from 'firebase/auth';
import {
  BarChart3,
  BookOpen,
  Bot,
  ClipboardCheck,
  LayoutDashboard,
  LogOut,
  Menu,
  Shield,
  Users,
  X,
} from 'lucide-react';
import {
  auth,
  authFetch,
  formatAuthError,
  logOut,
  safeParseJson,
  signInWithGoogle,
  signInWithGoogleRedirect,
} from './lib/firebase.ts';
import { BootScreen, ParticleField } from './components/HoloCore.tsx';
import { LandingPage } from './components/LandingPage.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { StarkAiView } from './components/StarkAiView.tsx';
import { AssessmentView } from './components/AssessmentView.tsx';
import { AnalyticsView } from './components/AnalyticsView.tsx';
import { LearningHubView } from './components/LearningHubView.tsx';
import { TeacherView } from './components/TeacherView.tsx';
import { AdminView } from './components/AdminView.tsx';
import type { AppView, UserProfile } from './types.ts';

ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  LineElement,
  PointElement,
  Filler,
  Tooltip,
  Legend,
);

export default function App() {
  const [booting, setBooting] = useState(true);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [hasFirebaseUser, setHasFirebaseUser] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [activeView, setActiveView] = useState<AppView>('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [preselectAssessmentId, setPreselectAssessmentId] = useState<number | null>(null);
  const syncInFlightRef = useRef<Promise<boolean> | null>(null);

  const syncProfile = useCallback(async (): Promise<boolean> => {
    if (syncInFlightRef.current) {
      return syncInFlightRef.current;
    }

    const promise = (async () => {
      try {
        const res = await authFetch('/api/me');
        const json = await safeParseJson<{ user?: UserProfile; error?: string }>(res);
        if (res.ok && json?.user) {
          setUserProfile(json.user);
          setAuthError(null);
          return true;
        }
        const message =
          json?.error ||
          (res.status === 503
            ? 'Your account database is waking up. Please retry in a few seconds.'
            : 'Unable to load your profile. Please try signing in again.');
        setAuthError(message);
        return false;
      } catch (err) {
        setAuthError(formatAuthError(err));
        return false;
      } finally {
        syncInFlightRef.current = null;
      }
    })();

    syncInFlightRef.current = promise;
    return promise;
  }, []);

  useEffect(() => {
    // Capture result if user completed a fallback redirect sign-in
    void getRedirectResult(auth).catch((err) => {
      setAuthError(formatAuthError(err));
    });

    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setHasFirebaseUser(false);
        setUserProfile(null);
        setBooting(false);
        return;
      }
      setHasFirebaseUser(true);
      await syncProfile();
      setBooting(false);
    });
    return () => unsubscribe();
  }, [syncProfile]);

  const handleSignIn = async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      // If user is already signed in with Firebase but profile sync failed, retry sync directly
      if (auth.currentUser && !userProfile) {
        const ok = await syncProfile();
        if (ok) return;
      }
      await signInWithGoogle();
      setHasFirebaseUser(true);
      await syncProfile();
    } catch (err) {
      setAuthError(formatAuthError(err));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleRedirectSignIn = async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signInWithGoogleRedirect();
    } catch (err) {
      setAuthError(formatAuthError(err));
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    await logOut();
    setHasFirebaseUser(false);
    setUserProfile(null);
    setAuthError(null);
    setActiveView('dashboard');
  };

  if (booting) {
    return <BootScreen />;
  }

  if (!userProfile) {
    return (
      <LandingPage
        onAuthenticate={handleSignIn}
        onRetrySync={hasFirebaseUser ? () => void handleSignIn() : undefined}
        onRedirectAuthenticate={handleRedirectSignIn}
        onResetSession={hasFirebaseUser ? () => void handleSignOut() : undefined}
        authError={authError}
        authBusy={authBusy}
      />
    );
  }

  const navItems: Array<{ id: AppView; label: string; icon: typeof LayoutDashboard; show: boolean }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, show: true },
    { id: 'tutor', label: 'STARK AI Tutor', icon: Bot, show: true },
    { id: 'assessments', label: 'Assessments', icon: ClipboardCheck, show: true },
    { id: 'analytics', label: 'Analytics', icon: BarChart3, show: true },
    { id: 'hub', label: 'Learning Hub', icon: BookOpen, show: true },
    {
      id: 'teacher',
      label: 'Teacher Desk',
      icon: Users,
      show: userProfile.role === 'teacher' || userProfile.role === 'admin',
    },
    { id: 'admin', label: 'Admin Console', icon: Shield, show: userProfile.role === 'admin' },
  ];

  const currentLabel = navItems.find((n) => n.id === activeView)?.label ?? 'Dashboard';

  return (
    <div className="relative min-h-screen bg-[#050B16] text-[#F5FAFF] flex">
      <ParticleField />

      {/* Mobile sidebar backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Workspace Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 h-screen w-64 shrink-0 bg-[#0B1424]/95 border-r border-[#00E5FF]/14 flex flex-col justify-between transition-transform duration-200 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="p-5 space-y-6">
          <div className="flex items-center justify-between">
            <button
              onClick={() => setActiveView('dashboard')}
              className="font-display text-base font-semibold tracking-[0.12em] text-[#F5FAFF] whitespace-nowrap cursor-pointer"
            >
              STARK SOLUTIONS
            </button>
            <button
              onClick={() => setSidebarOpen(false)}
              className="lg:hidden text-[#8FA9C4] hover:text-[#F5FAFF]"
              aria-label="Close navigation"
            >
              <X size={18} />
            </button>
          </div>

          <nav className="space-y-1">
            {navItems
              .filter((item) => item.show)
              .map((item) => {
                const Icon = item.icon;
                const active = activeView === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      setActiveView(item.id);
                      setSidebarOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-[#00E5FF]/14 text-[#00E5FF] border border-[#00E5FF]/30'
                        : 'text-[#8FA9C4] hover:text-[#F5FAFF] hover:bg-[#00E5FF]/6 border border-transparent'
                    }`}
                  >
                    <Icon size={17} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
          </nav>
        </div>

        <div className="p-5 border-t border-[#00E5FF]/12 space-y-3">
          <div className="flex items-center gap-3">
            {userProfile.avatarUrl ? (
              <img
                src={userProfile.avatarUrl}
                alt={userProfile.displayName}
                referrerPolicy="no-referrer"
                className="w-9 h-9 rounded-full object-cover border border-[#00E5FF]/30"
              />
            ) : (
              <div className="w-9 h-9 rounded-full bg-[#007BFF]/25 border border-[#00E5FF]/30 flex items-center justify-center text-xs font-semibold text-[#00E5FF]">
                {userProfile.displayName.charAt(0).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <p className="text-sm font-medium text-[#F5FAFF] truncate">
                {userProfile.displayName}
              </p>
              <p className="text-xs text-[#8FA9C4] capitalize">{userProfile.role}</p>
            </div>
          </div>

          <button
            onClick={() => void handleSignOut()}
            className="w-full flex items-center justify-center gap-2 py-2 rounded-lg border border-[#8FA9C4]/20 text-xs text-[#8FA9C4] hover:text-[#F5FAFF] hover:border-[#00E5FF]/35 transition-colors cursor-pointer"
          >
            <LogOut size={14} />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="relative z-10 flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-14 px-6 bg-[#050B16]/85 backdrop-blur-xl border-b border-[#00E5FF]/12 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-1.5 rounded-md border border-[#00E5FF]/20 text-[#F5FAFF]"
              aria-label="Open navigation"
            >
              <Menu size={18} />
            </button>
            <p className="text-sm text-[#8FA9C4] whitespace-nowrap">
              StudyAI <span aria-hidden="true">/</span>{' '}
              <span className="text-[#F5FAFF] font-medium">{currentLabel}</span>
            </p>
          </div>

          <button
            onClick={() => setActiveView('tutor')}
            className="px-3.5 py-1.5 rounded-lg bg-[#00E5FF]/12 border border-[#00E5FF]/30 text-xs font-medium text-[#00E5FF] hover:bg-[#00E5FF] hover:text-[#050B16] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            STARK AI
          </button>
        </header>

        <main className="flex-1 p-5 lg:p-8 max-w-7xl w-full mx-auto">
          {activeView === 'dashboard' && (
            <DashboardView
              onNavigate={setActiveView}
              onProfileUpdated={(updated) => setUserProfile(updated)}
            />
          )}
          {activeView === 'tutor' && <StarkAiView />}
          {activeView === 'assessments' && (
            <AssessmentView
              preselectedAssessmentId={preselectAssessmentId}
              onClearPreselect={() => setPreselectAssessmentId(null)}
            />
          )}
          {activeView === 'analytics' && <AnalyticsView />}
          {activeView === 'hub' && (
            <LearningHubView
              onLaunchAssessment={(id) => {
                setPreselectAssessmentId(id);
                setActiveView('assessments');
              }}
            />
          )}
          {activeView === 'teacher' && <TeacherView />}
          {activeView === 'admin' && <AdminView />}
        </main>
      </div>
    </div>
  );
}

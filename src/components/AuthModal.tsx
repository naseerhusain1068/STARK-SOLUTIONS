import { useState, type FormEvent } from 'react';
import { X, ArrowRight } from 'lucide-react';
import { safeParseJson, setSessionToken } from '../lib/api.ts';
import type { UserProfile } from '../types.ts';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onAuthenticated: (user: UserProfile) => void;
  initialMode?: 'login' | 'register';
}

export function AuthModal({
  open,
  onClose,
  onAuthenticated,
  initialMode = 'login',
}: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'student' | 'teacher'>('student');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const payload =
        mode === 'login'
          ? { email: email.trim(), password }
          : { displayName: displayName.trim(), email: email.trim(), password, role };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await safeParseJson<{ token?: string; user?: UserProfile; error?: string }>(res);
      if (!res.ok || !json?.token || !json?.user) {
        if (!json && (res.status === 404 || res.status === 405)) {
          throw new Error(
            'The backend API (/api) is not running on this deployment. Redeploy with the server function enabled (vercel.json + api/index.ts) or use the AI Studio full-stack deployment.',
          );
        }
        if (!json && res.status >= 500) {
          throw new Error(
            `Authentication server returned an error (HTTP ${res.status}). Check your server logs and database environment variables.`,
          );
        }
        throw new Error(json?.error || `Authentication failed (HTTP ${res.status}).`);
      }

      setSessionToken(json.token);
      onAuthenticated(json.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach server.');
    } finally {
      setBusy(false);
    }
  };

  const handleGuest = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/guest', { method: 'POST' });
      const json = await safeParseJson<{ token?: string; user?: UserProfile; error?: string }>(res);
      if (!res.ok || !json?.token || !json?.user) {
        if (!json && (res.status === 404 || res.status === 405)) {
          throw new Error(
            'The backend API (/api) is not running on this deployment. Redeploy with the server function enabled (vercel.json + api/index.ts) or use the AI Studio full-stack deployment.',
          );
        }
        if (!json && res.status >= 500) {
          throw new Error(
            `Authentication server returned an error (HTTP ${res.status}). Check your server logs and database environment variables.`,
          );
        }
        throw new Error(json?.error || `Could not open workspace (HTTP ${res.status}).`);
      }
      setSessionToken(json.token);
      onAuthenticated(json.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to open workspace.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#050B16]/80 backdrop-blur-md flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="w-full max-w-md glass-panel rounded-2xl p-6 lg:p-7 border border-[#00E5FF]/30 space-y-5 relative">
        <button
          type="button"
          onClick={onClose}
          className="absolute top-5 right-5 text-[#8FA9C4] hover:text-[#F5FAFF] cursor-pointer"
          aria-label="Close sign in dialog"
        >
          <X size={18} />
        </button>

        <div className="space-y-1">
          <p className="text-xs font-medium text-[#00E5FF]">STARK SOLUTIONS · StudyAI</p>
          <h2 id="auth-modal-title" className="font-display text-2xl font-semibold text-[#F5FAFF]">
            {mode === 'login' ? 'Sign in to your account' : 'Create your account'}
          </h2>
          <p className="text-xs text-[#8FA9C4]">
            Accounts and sessions are stored directly in your PostgreSQL database.
          </p>
        </div>

        {/* Mode toggle */}
        <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#050B16] border border-[#00E5FF]/15">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`py-2 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
              mode === 'login'
                ? 'bg-[#00E5FF] text-[#050B16]'
                : 'text-[#8FA9C4] hover:text-[#F5FAFF]'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError(null);
            }}
            className={`py-2 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
              mode === 'register'
                ? 'bg-[#00E5FF] text-[#050B16]'
                : 'text-[#8FA9C4] hover:text-[#F5FAFF]'
            }`}
          >
            Create Account
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-red-500/10 border border-red-400/35 text-xs text-red-200">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'register' && (
            <label className="block space-y-1.5">
              <span className="text-xs text-[#8FA9C4]">Full Name</span>
              <input
                type="text"
                required
                minLength={2}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Naseer Husain"
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#050B16] border border-[#00E5FF]/20 text-sm text-[#F5FAFF] placeholder:text-[#8FA9C4]/50 focus:outline-none focus:border-[#00E5FF]"
              />
            </label>
          )}

          <label className="block space-y-1.5">
            <span className="text-xs text-[#8FA9C4]">Email Address</span>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@university.edu"
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#050B16] border border-[#00E5FF]/20 text-sm text-[#F5FAFF] placeholder:text-[#8FA9C4]/50 focus:outline-none focus:border-[#00E5FF]"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs text-[#8FA9C4]">Password</span>
            <input
              type="password"
              required
              minLength={mode === 'register' ? 6 : 1}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === 'register' ? 'At least 6 characters' : 'Enter your password'}
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#050B16] border border-[#00E5FF]/20 text-sm text-[#F5FAFF] placeholder:text-[#8FA9C4]/50 focus:outline-none focus:border-[#00E5FF]"
            />
          </label>

          {mode === 'register' && (
            <label className="block space-y-1.5">
              <span className="text-xs text-[#8FA9C4]">Account Role</span>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as 'student' | 'teacher')}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#050B16] border border-[#00E5FF]/20 text-sm text-[#F5FAFF] focus:outline-none focus:border-[#00E5FF]"
              >
                <option value="student">Student</option>
                <option value="teacher">Teacher</option>
              </select>
            </label>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-lg bg-[#00E5FF] text-[#050B16] text-sm font-semibold hover:bg-[#49EEFF] transition-colors cursor-pointer disabled:opacity-60"
          >
            {busy ? 'Please wait...' : mode === 'login' ? 'Sign In' : 'Create Account'}
            <ArrowRight size={16} />
          </button>
        </form>

        <div className="pt-3 border-t border-[#00E5FF]/12 space-y-2">
          <button
            type="button"
            onClick={() => void handleGuest()}
            disabled={busy}
            className="w-full py-2.5 rounded-lg border border-[#00E5FF]/30 text-xs font-semibold text-[#00E5FF] hover:bg-[#00E5FF]/10 transition-colors cursor-pointer disabled:opacity-60"
          >
            Continue Instantly as Guest Student
          </button>
        </div>
      </div>
    </div>
  );
}

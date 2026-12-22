import { initializeApp, getApps, getApp, type FirebaseApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  getAuth,
  GoogleAuthProvider,
  inMemoryPersistence,
  setPersistence,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const CLIENT_APP_NAME = 'studyai-client';

const app: FirebaseApp = getApps().some((a) => a.name === CLIENT_APP_NAME)
  ? getApp(CLIENT_APP_NAME)
  : initializeApp(firebaseConfig, CLIENT_APP_NAME);

export const auth = getAuth(app);

export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({ prompt: 'select_account' });

// Configure resilient persistence for both standard browsers and restricted/sandboxed iframes
const persistenceReady: Promise<void> = (async () => {
  try {
    await setPersistence(auth, browserLocalPersistence);
  } catch {
    try {
      await setPersistence(auth, browserSessionPersistence);
    } catch {
      try {
        await setPersistence(auth, inMemoryPersistence);
      } catch {
        // Default SDK persistence remains active
      }
    }
  }
})();

export function formatAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code ?? '')
      : '';
  const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';

  switch (code) {
    case 'auth/unauthorized-domain':
      return `Sign-in is not yet authorized for ${host}. Add "${host}" under Firebase Console → Authentication → Settings → Authorized domains, then try again.`;
    case 'auth/popup-blocked':
      return 'The sign-in popup was blocked by your browser. Please allow popups for this site or use redirect sign-in.';
    case 'auth/popup-closed-by-user':
      return 'Sign-in window was closed before completing authentication. Click Get Started to try again.';
    case 'auth/cancelled-popup-request':
      return 'A sign-in window is already open. Please finish or close it and try again.';
    case 'auth/network-request-failed':
      return 'Network error while reaching Google Sign-In. Please check your connection and try again.';
    case 'auth/invalid-api-key':
    case 'auth/api-key-not-valid':
      return 'Authentication configuration is invalid. Please check your Firebase web config.';
    case 'auth/user-disabled':
      return 'This account has been disabled. Please contact your administrator.';
    case 'auth/operation-not-allowed':
      return 'Google Sign-In is disabled in the Firebase project. Enable the Google provider in Firebase Console → Authentication → Sign-in method.';
    case 'auth/account-exists-with-different-credential':
      return 'An account already exists with this email using a different sign-in method.';
    case 'auth/internal-error':
      return 'Sign-in encountered a temporary provider error. Please refresh the page and try again.';
    default:
      if (error instanceof Error && error.message) {
        return error.message.replace(/^Firebase:\s*/i, '').trim();
      }
      return 'Authentication failed. Please try again.';
  }
}

export async function signInWithGoogle(): Promise<User> {
  await persistenceReady;
  try {
    const credential = await signInWithPopup(auth, googleAuthProvider);
    return credential.user;
  } catch (error) {
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: unknown }).code ?? '')
        : '';
    if (code === 'auth/popup-blocked') {
      throw new Error(formatAuthError(error));
    }
    throw new Error(formatAuthError(error));
  }
}

export async function signInWithGoogleRedirect(): Promise<void> {
  await persistenceReady;
  await signInWithRedirect(auth, googleAuthProvider);
}

export const logOut = () => signOut(auth);

export async function safeParseJson<T = Record<string, unknown>>(res: Response): Promise<T | null> {
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.toLowerCase().includes('application/json')) {
    return null;
  }
  try {
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  await persistenceReady;
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in to continue.');
  }

  const doFetch = async (forceRefresh: boolean): Promise<Response> => {
    const token = await user.getIdToken(forceRefresh);
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${token}`);
    if (typeof init.body === 'string' && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    return fetch(input, { ...init, headers });
  };

  let response = await doFetch(false);
  // If server rejects with 401 (e.g. token expired or Cloud Run clock skew), force-refresh once and retry
  if (response.status === 401 && auth.currentUser) {
    response = await doFetch(true);
  }
  return response;
}

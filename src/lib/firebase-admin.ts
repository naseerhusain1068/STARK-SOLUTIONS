import { initializeApp, getApps, getApp, type App } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import firebaseConfig from '../../firebase-applet-config.json';

const ADMIN_APP_NAME = 'studyai-firebase-admin';
const FIREBASE_PROJECT_ID = firebaseConfig.projectId;
const FIREBASE_ISSUER = `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`;
const FIREBASE_JWKS_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

const adminApp: App = getApps().some((a) => a.name === ADMIN_APP_NAME)
  ? getApp(ADMIN_APP_NAME)
  : initializeApp(
      {
        projectId: FIREBASE_PROJECT_ID,
      },
      ADMIN_APP_NAME,
    );

export const adminAuth = getAuth(adminApp);
export const firebaseProjectId = FIREBASE_PROJECT_ID;

const firebaseJwks = createRemoteJWKSet(new URL(FIREBASE_JWKS_URL));

export interface VerifiedIdentity {
  uid: string;
  email: string;
  name: string;
  picture: string;
  provider: 'firebase' | 'supabase';
}

export async function verifyFirebaseToken(token: string): Promise<VerifiedIdentity> {
  // Primary verification via firebase-admin bound to explicit named app & projectId
  try {
    const decoded: DecodedIdToken = await adminAuth.verifyIdToken(token);
    return {
      uid: decoded.uid,
      email: (decoded.email ?? '').toLowerCase(),
      name: typeof decoded.name === 'string' ? decoded.name.trim() : '',
      picture: typeof decoded.picture === 'string' ? decoded.picture : '',
      provider: 'firebase',
    };
  } catch (adminError) {
    // Fallback strictly verifies the exact same cryptographic RS256 signature against Google's
    // official Firebase public JWK certificates (protects against Cloud Run ADC/project env conflicts)
    try {
      const { payload } = await jwtVerify(token, firebaseJwks, {
        issuer: FIREBASE_ISSUER,
        audience: FIREBASE_PROJECT_ID,
      });
      const uid = typeof payload.sub === 'string' ? payload.sub : '';
      if (!uid) {
        throw new Error('Verified Firebase token missing subject claim.');
      }
      const email = typeof payload['email'] === 'string' ? payload['email'].toLowerCase() : '';
      const name = typeof payload['name'] === 'string' ? payload['name'].trim() : '';
      const picture = typeof payload['picture'] === 'string' ? payload['picture'] : '';
      return {
        uid,
        email,
        name,
        picture,
        provider: 'firebase',
      };
    } catch {
      throw adminError;
    }
  }
}

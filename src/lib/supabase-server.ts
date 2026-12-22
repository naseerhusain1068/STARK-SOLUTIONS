import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { createRemoteJWKSet, jwtVerify, type JWTPayload } from 'jose';

const DEFAULT_PROJECT_REF = 'jneetoxqbapkwkrelhqo';

export function getSupabaseServerConfig() {
  const url = process.env['SUPABASE_URL']?.trim() || '';
  const publishableKey = process.env['SUPABASE_PUBLISHABLE_KEY']?.trim() || '';
  const secretKey = process.env['SUPABASE_SECRET_KEY']?.trim() || '';
  const jwksUrl =
    process.env['SUPABASE_JWKS_URL']?.trim() ||
    (url ? `${url.replace(/\/$/, '')}/auth/v1/.well-known/jwks.json` : '');
  const dbPasswordConfigured = Boolean(process.env['SUPABASE_DB_PASSWORD']?.trim());

  return {
    projectRef: DEFAULT_PROJECT_REF,
    url,
    publishableKey,
    secretKey,
    jwksUrl,
    hasUrl: Boolean(url),
    hasPublishableKey: Boolean(publishableKey),
    hasSecretKey: Boolean(secretKey),
    dbPasswordConfigured,
  };
}

let cachedPublicClient: SupabaseClient | null = null;
let cachedAdminClient: SupabaseClient | null = null;
let cachedJwks: ReturnType<typeof createRemoteJWKSet> | null = null;
let cachedJwksUrl = '';

export function getSupabasePublicClient(): SupabaseClient | null {
  const { url, publishableKey } = getSupabaseServerConfig();
  if (!url || !publishableKey) return null;
  if (!cachedPublicClient) {
    cachedPublicClient = createClient(url, publishableKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return cachedPublicClient;
}

export function getSupabaseAdminClient(): SupabaseClient | null {
  const { url, secretKey } = getSupabaseServerConfig();
  if (!url || !secretKey) return null;
  if (!cachedAdminClient) {
    cachedAdminClient = createClient(url, secretKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return cachedAdminClient;
}

export async function verifySupabaseJwt(token: string): Promise<JWTPayload> {
  const { jwksUrl, url } = getSupabaseServerConfig();
  if (!jwksUrl) {
    throw new Error('SUPABASE_JWKS_URL is not configured.');
  }
  if (!cachedJwks || cachedJwksUrl !== jwksUrl) {
    cachedJwks = createRemoteJWKSet(new URL(jwksUrl));
    cachedJwksUrl = jwksUrl;
  }
  const issuer = url ? `${url.replace(/\/$/, '')}/auth/v1` : undefined;
  const { payload } = await jwtVerify(token, cachedJwks, issuer ? { issuer } : undefined);
  return payload;
}

export async function checkSupabaseConnectivity() {
  const cfg = getSupabaseServerConfig();
  let jwksReachable = false;
  let jwksKeyCount = 0;

  if (cfg.jwksUrl) {
    try {
      const resp = await fetch(cfg.jwksUrl, {
        signal: AbortSignal.timeout(5000),
      });
      if (resp.ok) {
        const body = (await resp.json()) as { keys?: unknown[] };
        jwksReachable = true;
        jwksKeyCount = Array.isArray(body.keys) ? body.keys.length : 0;
      }
    } catch {
      jwksReachable = false;
    }
  }

  return {
    configured: cfg.hasUrl && cfg.hasPublishableKey,
    secretKeyConfigured: cfg.hasSecretKey,
    dbPasswordConfigured: cfg.dbPasswordConfigured,
    jwksReachable,
    jwksKeyCount,
    projectRef: cfg.projectRef,
  };
}

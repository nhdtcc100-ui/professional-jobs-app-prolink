import {
  supabase,
  SUPABASE_URL,
  SUPABASE_ANON_KEY,
  AUTH_STORAGE_KEY,
  LEGACY_AUTH_STORAGE_KEY,
} from '../supabase';
import { logger } from '../logger';

function isJwtNearExpiry(token: string): boolean {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return false;
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    const payload = JSON.parse(atob(padded));
    if (typeof payload?.exp === 'number') {
      return payload.exp * 1000 < Date.now() + 15_000;
    }
  } catch {
    // Non-JWT or malformed token: let server validate
  }
  return false;
}

/** Reads the persisted Supabase user access token synchronously from localStorage. */
export function getStoredAccessToken(): string | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw =
      window.localStorage.getItem(AUTH_STORAGE_KEY) ||
      window.localStorage.getItem(LEGACY_AUTH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const token = parsed?.access_token || parsed?.currentSession?.access_token;
    return typeof token === 'string' && token.length > 0 ? token : null;
  } catch {
    return null;
  }
}

/** Refreshes the Supabase auth session with a bounded timeout and returns the new access token if available. */
export async function refreshAccessToken(timeoutMs = 4500): Promise<string | null> {
  try {
    const res = await Promise.race([
      supabase.auth.refreshSession(),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), timeoutMs)),
    ]);
    const refreshedToken = (res as any)?.data?.session?.access_token;
    if (typeof refreshedToken === 'string' && refreshedToken.length > 0) {
      return refreshedToken;
    }
  } catch (err) {
    logger.warn('[supabaseRest] refreshSession failed:', err);
  }
  return getStoredAccessToken();
}

/** Resolves the best available bearer token without blocking on supabase-js internal locks unless expired/missing. */
export async function getEffectiveAccessToken(): Promise<string> {
  const stored = getStoredAccessToken();
  if (stored && !isJwtNearExpiry(stored)) {
    return stored;
  }
  if (stored && isJwtNearExpiry(stored)) {
    const refreshed = await refreshAccessToken(3500);
    if (refreshed) return refreshed;
    return stored;
  }
  try {
    const res = await Promise.race([
      supabase.auth.getSession(),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 2500)),
    ]);
    const sessionToken = (res as any)?.data?.session?.access_token;
    if (typeof sessionToken === 'string' && sessionToken.length > 0) {
      return sessionToken;
    }
  } catch {
    // Fallback below
  }
  return SUPABASE_ANON_KEY;
}

/** Extracts an unmigrated/missing column name from PostgREST (PGRST204) or PostgreSQL (42703) error messages. */
export function extractMissingColumn(errMsg: string): string | null {
  if (!errMsg) return null;
  const pgrstMatch = errMsg.match(/Could not find the '([^']+)' column/i);
  if (pgrstMatch?.[1]) return pgrstMatch[1];

  const pgMatch = errMsg.match(
    /column\s+(?:[a-z0-9_]+\.)?"?([a-z0-9_]+)"?\s+(?:of relation\s+"[^"]+"\s+)?does not exist/i
  );
  if (pgMatch?.[1]) return pgMatch[1];

  return null;
}

export interface RestMutationOptions {
  table: string;
  method: 'POST' | 'PATCH';
  query?: string;
  payload: Record<string, any>;
  prefer?: 'return=representation' | 'return=minimal';
  timeoutMs?: number;
}

export interface RestMutationResult {
  data: any[] | null;
  error: any;
  status?: number;
  timedOut?: boolean;
}

/**
 * Executes a schema-resilient direct REST mutation against Supabase PostgREST.
 * Automatically refreshes expired JWTs on 401 and strips unmigrated optional columns on PGRST204/42703.
 */
export async function schemaResilientRestMutation({
  table,
  method,
  query,
  payload,
  prefer = 'return=representation',
  timeoutMs = 12_000,
}: RestMutationOptions): Promise<RestMutationResult> {
  const safePayload: Record<string, any> = { ...payload };
  const url = `${SUPABASE_URL}/rest/v1/${table}${query ? `?${query}` : ''}`;
  let token = await getEffectiveAccessToken();
  let refreshedOnce = false;

  const maxAttempts = Math.max(4, Object.keys(safePayload).length + 3);

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    if (Object.keys(safePayload).length === 0) {
      return { data: null, error: { message: 'لا توجد أعمدة صالحة للتحديث' } };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await fetch(url, {
        method,
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          Prefer: prefer,
        },
        body: JSON.stringify(safePayload),
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (res.ok) {
        if (prefer === 'return=minimal' || res.status === 204) {
          return { data: [safePayload], error: null, status: res.status };
        }
        const rows = await res.json().catch(() => []);
        return {
          data: Array.isArray(rows) ? rows : rows ? [rows] : [],
          error: null,
          status: res.status,
        };
      }

      const errJson = await res.json().catch(() => null);
      const errMsg = String(
        errJson?.message || errJson?.details || errJson?.hint || `HTTP ${res.status}`
      );

      // Refresh expired JWT once on 401/JWT errors
      if (
        !refreshedOnce &&
        (res.status === 401 ||
          errMsg.toLowerCase().includes('jwt') ||
          errMsg.toLowerCase().includes('expired'))
      ) {
        refreshedOnce = true;
        const fresh = await refreshAccessToken(4500);
        if (fresh) {
          token = fresh;
          continue;
        }
      }

      // Strip missing optional column if schema in DB doesn't include it yet
      const missingCol = extractMissingColumn(errMsg);
      if (missingCol && Object.prototype.hasOwnProperty.call(safePayload, missingCol)) {
        logger.warn(
          `[supabaseRest] Stripping unmigrated column '${missingCol}' from ${table} and retrying`
        );
        delete safePayload[missingCol];
        continue;
      }

      return {
        data: null,
        error: {
          message: errMsg,
          code: errJson?.code,
          details: errJson?.details,
          status: res.status,
        },
        status: res.status,
      };
    } catch (err: any) {
      clearTimeout(timer);
      const isAbort = err?.name === 'AbortError';
      return {
        data: null,
        error: new Error(
          isAbort
            ? `TIMEOUT: ${method} ${table} (${Math.round(timeoutMs / 1000)}s)`
            : err?.message || 'خطأ في الاتصال بالخادم'
        ),
        timedOut: isAbort,
      };
    }
  }

  return {
    data: null,
    error: { message: `تعذر إكمال العملية على جدول ${table} بعد عدة محاولات` },
  };
}

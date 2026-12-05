/**
 * VSE Photo Editor — Google Identity Services (GIS) Client-Side Authentication
 *
 * Security & Privacy design:
 * - No client secret and no backend server are used.
 * - The GIS script (https://accounts.google.com/gsi/client) is loaded lazily
 *   only when the user clicks "Sign in with Google" or "Reconnect", or on startup
 *   ONLY if the user had previously connected their account.
 * - OAuth access tokens are kept strictly in JavaScript memory (`inMemoryToken`)
 *   and are NEVER written to localStorage, sessionStorage, or IndexedDB.
 * - Only non-sensitive connection state and display profile (name, email, picture)
 *   are remembered locally so Settings > Account renders cleanly offline.
 */

import { GOOGLE_CLIENT_ID, GOOGLE_OAUTH_SCOPES } from '../config';
import type { GoogleUserProfile } from '../types/editor';

const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client';
const ACCOUNT_STORAGE_KEY = 'vse_google_account_v1';
const USERINFO_ENDPOINT = 'https://www.googleapis.com/oauth2/v3/userinfo';
const REVOKE_ENDPOINT = 'https://oauth2.googleapis.com/revoke';

/** Refresh slightly before Google's ~3600s token expiry to avoid mid-request 401s. */
const TOKEN_EXPIRY_SAFETY_MS = 120_000;

interface GisTokenResponse {
  access_token?: string;
  expires_in?: number;
  scope?: string;
  error?: string;
  error_description?: string;
}

interface GisErrorResponse {
  type?: string;
  message?: string;
}

interface GisTokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string; hint?: string }) => void;
}

interface GoogleIdentityGlobal {
  accounts?: {
    oauth2?: {
      initTokenClient: (config: {
        client_id: string;
        scope: string;
        callback: (resp: GisTokenResponse) => void;
        error_callback?: (err: GisErrorResponse) => void;
      }) => GisTokenClient;
      revoke?: (token: string, done?: () => void) => void;
    };
  };
}

export interface PersistedAccountState {
  connected: boolean;
  profile: GoogleUserProfile | null;
}

export interface TokenAcquisitionResult {
  ok: boolean;
  accessToken?: string;
  profile?: GoogleUserProfile | null;
  reason?:
    | 'offline'
    | 'interaction_required'
    | 'permission_denied'
    | 'popup_blocked'
    | 'script_load_failed'
    | 'cancelled'
    | 'unknown';
  message?: string;
}

// ---- Strict in-memory token state (never persisted to browser storage) ----
let inMemoryToken: { accessToken: string; expiresAt: number } | null = null;
let gisLoadPromise: Promise<void> | null = null;
let tokenClient: GisTokenClient | null = null;
let pendingTokenRequest: {
  resolve: (res: TokenAcquisitionResult) => void;
  timerId: number | null;
  isSilent: boolean;
} | null = null;

function sanitizeAvatarUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  // Block non-HTTPS schemes (e.g. javascript:, data:) before rendering in <img src>
  if (trimmed.startsWith('https://')) {
    return trimmed;
  }
  return '';
}

export function loadPersistedAccountState(): PersistedAccountState {
  try {
    const raw = localStorage.getItem(ACCOUNT_STORAGE_KEY);
    if (!raw) return { connected: false, profile: null };
    const parsed = JSON.parse(raw) as Partial<PersistedAccountState>;
    const connected = Boolean(parsed.connected);
    const p = parsed.profile;
    const profile: GoogleUserProfile | null =
      p && typeof p === 'object'
        ? {
            name: String(p.name || '').trim(),
            email: String(p.email || '').trim(),
            picture: sanitizeAvatarUrl(p.picture),
          }
        : null;
    return { connected, profile };
  } catch {
    return { connected: false, profile: null };
  }
}

export function savePersistedAccountState(state: PersistedAccountState): void {
  try {
    if (!state.connected) {
      localStorage.removeItem(ACCOUNT_STORAGE_KEY);
      return;
    }
    localStorage.setItem(
      ACCOUNT_STORAGE_KEY,
      JSON.stringify({
        connected: true,
        profile: state.profile
          ? {
              name: state.profile.name,
              email: state.profile.email,
              picture: sanitizeAvatarUrl(state.profile.picture),
            }
          : null,
      })
    );
  } catch {
    // Ignore storage quota errors cleanly
  }
}

/**
 * Returns the active in-memory OAuth access token if present and not near expiry.
 */
export function getValidMemoryAccessToken(): string | null {
  if (!inMemoryToken || !inMemoryToken.accessToken) return null;
  if (Date.now() >= inMemoryToken.expiresAt - TOKEN_EXPIRY_SAFETY_MS) {
    return null;
  }
  return inMemoryToken.accessToken;
}

export function getMemoryTokenExpiresAt(): number | null {
  return inMemoryToken ? inMemoryToken.expiresAt : null;
}

export function clearMemoryAccessToken(): void {
  inMemoryToken = null;
}

/**
 * Returns true if the GIS OAuth2 token client library is already loaded in memory.
 */
export function isGisReady(): boolean {
  const g = (window as unknown as { google?: GoogleIdentityGlobal }).google;
  return Boolean(g?.accounts?.oauth2?.initTokenClient);
}

/**
 * Lazily injects Google Identity Services script only when needed.
 */
export function loadGisScript(): Promise<void> {
  if (isGisReady()) {
    return Promise.resolve();
  }
  if (gisLoadPromise) return gisLoadPromise;

  gisLoadPromise = new Promise<void>((resolve, reject) => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      gisLoadPromise = null;
      reject(new Error('No network connection.'));
      return;
    }

    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${GIS_SCRIPT_URL}"]`
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => {
          gisLoadPromise = null;
          reject(new Error('Could not load Google Sign-In library.'));
        },
        { once: true }
      );
      return;
    }

    const script = document.createElement('script');
    script.src = GIS_SCRIPT_URL;
    script.async = true;
    script.defer = true;
    script.onload = () => {
      const loaded = (window as unknown as { google?: GoogleIdentityGlobal }).google;
      if (loaded?.accounts?.oauth2?.initTokenClient) {
        resolve();
      } else {
        gisLoadPromise = null;
        reject(new Error('Google Sign-In library loaded without OAuth2 client.'));
      }
    };
    script.onerror = () => {
      gisLoadPromise = null;
      reject(new Error('Could not reach Google Sign-In. Check your internet connection.'));
    };
    document.head.appendChild(script);
  });

  return gisLoadPromise;
}

function finishPendingRequest(res: TokenAcquisitionResult): void {
  const req = pendingTokenRequest;
  if (!req) return;
  pendingTokenRequest = null;
  if (req.timerId !== null) {
    window.clearTimeout(req.timerId);
  }
  req.resolve(res);
}

function ensureTokenClient(): GisTokenClient {
  if (tokenClient) return tokenClient;
  const g = (window as unknown as { google?: GoogleIdentityGlobal }).google;
  const oauth2 = g?.accounts?.oauth2;
  if (!oauth2?.initTokenClient) {
    throw new Error('Google Identity Services not initialized.');
  }

  tokenClient = oauth2.initTokenClient({
    client_id: GOOGLE_CLIENT_ID,
    scope: GOOGLE_OAUTH_SCOPES.join(' '),
    callback: (resp: GisTokenResponse) => {
      if (resp.error) {
        const errCode = String(resp.error).toLowerCase();
        if (errCode === 'access_denied') {
          finishPendingRequest({
            ok: false,
            reason: 'permission_denied',
            message: 'Permission denied. Local editing still works.',
          });
          return;
        }
        if (
          errCode === 'interaction_required' ||
          errCode === 'consent_required' ||
          errCode === 'login_required'
        ) {
          finishPendingRequest({
            ok: false,
            reason: 'interaction_required',
            message: 'Please tap Reconnect to refresh your Google Drive session.',
          });
          return;
        }
        finishPendingRequest({
          ok: false,
          reason: 'unknown',
          message: resp.error_description || 'Could not sign in with Google.',
        });
        return;
      }

      if (!resp.access_token) {
        finishPendingRequest({
          ok: false,
          reason: 'unknown',
          message: 'Google did not return an access token.',
        });
        return;
      }

      const expiresInSec = Math.max(60, Number(resp.expires_in) || 3600);
      inMemoryToken = {
        accessToken: resp.access_token,
        expiresAt: Date.now() + expiresInSec * 1000,
      };
      finishPendingRequest({ ok: true, accessToken: resp.access_token });
    },
    error_callback: (err: GisErrorResponse) => {
      const errType = String(err?.type || '').toLowerCase();
      if (errType === 'popup_closed') {
        finishPendingRequest({
          ok: false,
          reason: 'cancelled',
          message: 'Google sign-in was cancelled.',
        });
        return;
      }
      if (errType === 'popup_failed_to_open') {
        finishPendingRequest({
          ok: false,
          reason: 'popup_blocked',
          message:
            'Sign-in pop-up was blocked by the browser. Allow pop-ups for this site and tap again.',
        });
        return;
      }
      finishPendingRequest({
        ok: false,
        reason: 'unknown',
        message: err?.message || 'Google sign-in failed.',
      });
    },
  });

  return tokenClient;
}

/**
 * Warms up GIS script & token client when user presses Sign In / Reconnect,
 * so subsequent or click-time `requestAccessToken()` runs synchronously.
 */
export function preloadGisScript(): void {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  if (isGisReady()) {
    try {
      ensureTokenClient();
    } catch {
      // ignore
    }
    return;
  }
  void loadGisScript()
    .then(() => {
      try {
        ensureTokenClient();
      } catch {
        // ignore
      }
    })
    .catch(() => undefined);
}

/**
 * Fetches basic profile info (name, email, picture) using the access token.
 */
export async function fetchGoogleUserProfile(
  accessToken: string
): Promise<GoogleUserProfile | null> {
  try {
    const res = await fetch(USERINFO_ENDPOINT, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      name?: string;
      email?: string;
      picture?: string;
    };
    const profile: GoogleUserProfile = {
      name: String(data.name || data.email || 'Google Account').trim(),
      email: String(data.email || '').trim(),
      picture: sanitizeAvatarUrl(data.picture),
    };
    return profile;
  } catch {
    return null;
  }
}

/**
 * Requests a Google OAuth token via GIS.
 * - `interactive: true` triggers consent/account chooser when clicked by user.
 * - `interactive: false` uses `prompt: ''` to attempt quiet refresh when already connected.
 */
export async function requestGoogleAccessToken(options: {
  interactive: boolean;
  loginHint?: string;
}): Promise<TokenAcquisitionResult> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      ok: false,
      reason: 'offline',
      message: 'No network connection. Your local library keeps working offline.',
    };
  }

  let loadedSynchronously = isGisReady();

  // Skip `await` when GIS is already loaded so `client.requestAccessToken()` runs in the
  // synchronous click call stack and is not blocked by browser pop-up blockers.
  if (!loadedSynchronously) {
    try {
      await loadGisScript();
      ensureTokenClient();
    } catch (err) {
      return {
        ok: false,
        reason: 'script_load_failed',
        message:
          err instanceof Error ? err.message : 'Could not load Google Sign-In.',
      };
    }
  }

  // If this was an interactive tap that had to wait for the GIS script download first,
  // check if browser user-activation expired during download so we avoid triggering a
  // blocked popup error and instead prompt the now-ready synchronous second tap.
  if (!loadedSynchronously && options.interactive) {
    const navAct = (
      navigator as Navigator & { userActivation?: { isActive?: boolean } }
    ).userActivation;
    if (navAct && navAct.isActive === false) {
      return {
        ok: false,
        reason: 'popup_blocked',
        message: 'Google Sign-In is ready — tap "Sign in with Google" again to open the window.',
      };
    }
  }

  // Cancel any stale in-flight request before starting a new one
  if (pendingTokenRequest) {
    finishPendingRequest({
      ok: false,
      reason: 'cancelled',
      message: 'Replaced by newer sign-in attempt.',
    });
  }

  const client = ensureTokenClient();
  const isSilent = !options.interactive;

  const tokenResult = await new Promise<TokenAcquisitionResult>((resolve) => {
    // Silent refresh should fail fast (~8s) if blocked or session expired
    const timeoutMs = isSilent ? 8000 : 120_000;
    const timerId = window.setTimeout(() => {
      finishPendingRequest({
        ok: false,
        reason: isSilent ? 'interaction_required' : 'cancelled',
        message: isSilent
          ? 'Silent refresh timed out — tap Reconnect.'
          : 'Google sign-in timed out.',
      });
    }, timeoutMs);

    pendingTokenRequest = { resolve, timerId, isSilent };

    try {
      const override: { prompt?: string; hint?: string } = {
        prompt: options.interactive ? 'select_account' : '',
      };
      if (options.loginHint) {
        override.hint = options.loginHint;
      }
      client.requestAccessToken(override);
    } catch (err) {
      finishPendingRequest({
        ok: false,
        reason: 'unknown',
        message:
          err instanceof Error ? err.message : 'Could not start Google sign-in.',
      });
    }
  });

  if (!tokenResult.ok || !tokenResult.accessToken) {
    return tokenResult;
  }

  const profile = await fetchGoogleUserProfile(tokenResult.accessToken);
  if (profile) {
    savePersistedAccountState({ connected: true, profile });
  } else {
    const existing = loadPersistedAccountState();
    savePersistedAccountState({ connected: true, profile: existing.profile });
  }

  return {
    ok: true,
    accessToken: tokenResult.accessToken,
    profile,
  };
}

/**
 * Signs out by revoking the active in-memory token with Google and clearing
 * local connection state. Never deletes local photos or edits.
 */
export async function signOutAndRevokeGoogleToken(): Promise<void> {
  const token = inMemoryToken?.accessToken || null;
  inMemoryToken = null;
  savePersistedAccountState({ connected: false, profile: null });

  if (!token) return;

  try {
    const g = (window as unknown as { google?: GoogleIdentityGlobal }).google;
    if (g?.accounts?.oauth2?.revoke) {
      await new Promise<void>((resolve) => {
        g.accounts!.oauth2!.revoke!(token, () => resolve());
        window.setTimeout(resolve, 1500);
      });
      return;
    }
    await fetch(`${REVOKE_ENDPOINT}?token=${encodeURIComponent(token)}`, {
      method: 'POST',
      headers: { 'Content-type': 'application/x-www-form-urlencoded' },
    });
  } catch {
    // Token revocation is best-effort; memory token & local flag are already cleared
  }
}

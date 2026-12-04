const COGNITO_DOMAIN = (
  (import.meta.env.VITE_COGNITO_DOMAIN as string | undefined) ?? ''
)
  .trim()
  .replace(/\/+$/, '');

const CLIENT_ID = (
  (import.meta.env.VITE_COGNITO_CLIENT_ID as string | undefined) ?? ''
).trim();

const TOKENS_KEY = 'pedalhub_auth_tokens';
const VERIFIER_KEY = 'pedalhub_pkce_verifier';
const STATE_KEY = 'pedalhub_oauth_state';

interface StoredTokens {
  idToken: string;
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
}

interface TokenEndpointResponse {
  id_token: string;
  access_token: string;
  refresh_token?: string;
  expires_in: number;
}

export interface AuthUser {
  sub: string;
  email: string;
  name?: string;
}

let refreshPromise: Promise<StoredTokens | null> | null = null;

function assertAuthConfig(): void {
  if (!COGNITO_DOMAIN || !CLIENT_ID) {
    throw new Error(
      'Configuração do Cognito ausente. Verifique VITE_COGNITO_DOMAIN e VITE_COGNITO_CLIENT_ID.'
    );
  }
}

function getRedirectUri(): string {
  return window.location.origin;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  bytes.forEach((b) => {
    binary += String.fromCharCode(b);
  });
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function generateRandomString(byteLength = 32): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return toBase64Url(bytes);
}

async function generateCodeChallenge(verifier: string): Promise<string> {
  const data = new TextEncoder().encode(verifier);
  const hash = await crypto.subtle.digest('SHA-256', data);
  return toBase64Url(new Uint8Array(hash));
}

function decodeJwtPayload(token: string): Record<string, unknown> | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;

    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(
      base64.length + ((4 - (base64.length % 4)) % 4),
      '='
    );
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    const json = new TextDecoder().decode(bytes);
    return JSON.parse(json) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function getStoredTokens(): StoredTokens | null {
  const raw = localStorage.getItem(TOKENS_KEY);
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw) as Partial<StoredTokens>;
    if (
      typeof parsed.idToken !== 'string' ||
      typeof parsed.accessToken !== 'string' ||
      typeof parsed.expiresAt !== 'number'
    ) {
      return null;
    }

    return {
      idToken: parsed.idToken,
      accessToken: parsed.accessToken,
      refreshToken:
        typeof parsed.refreshToken === 'string'
          ? parsed.refreshToken
          : undefined,
      expiresAt: parsed.expiresAt,
    };
  } catch {
    return null;
  }
}

function saveTokens(tokens: StoredTokens): void {
  localStorage.setItem(TOKENS_KEY, JSON.stringify(tokens));
}

export function clearLocalSession(): void {
  localStorage.removeItem(TOKENS_KEY);
  sessionStorage.removeItem(VERIFIER_KEY);
  sessionStorage.removeItem(STATE_KEY);
}

// Redireciona para o Managed Login do Cognito com PKCE
export async function login(): Promise<void> {
  assertAuthConfig();

  const verifier = generateRandomString(32);
  const state = generateRandomString(16);
  const challenge = await generateCodeChallenge(verifier);

  sessionStorage.setItem(VERIFIER_KEY, verifier);
  sessionStorage.setItem(STATE_KEY, state);

  const params = new URLSearchParams({
    response_type: 'code',
    client_id: CLIENT_ID,
    redirect_uri: getRedirectUri(),
    scope: 'openid email profile',
    code_challenge_method: 'S256',
    code_challenge: challenge,
    state,
    lang: 'pt-BR',
  });

  window.location.href = `${COGNITO_DOMAIN}/oauth2/authorize?${params.toString()}`;
}

// Processa o retorno ?code=... do Cognito e troca por tokens JWT
export async function handleAuthCallback(): Promise<boolean> {
  const url = new URL(window.location.href);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const error = url.searchParams.get('error');

  if (error) {
    console.error(
      'Erro no retorno do Cognito:',
      error,
      url.searchParams.get('error_description')
    );
    window.history.replaceState({}, document.title, url.pathname);
    return false;
  }

  if (!code) return false;

  assertAuthConfig();

  const expectedState = sessionStorage.getItem(STATE_KEY);
  const verifier = sessionStorage.getItem(VERIFIER_KEY);

  sessionStorage.removeItem(STATE_KEY);
  sessionStorage.removeItem(VERIFIER_KEY);
  window.history.replaceState({}, document.title, url.pathname);

  if (!verifier || !expectedState || !state || state !== expectedState) {
    console.error('Validação de estado/PKCE falhou.');
    return false;
  }

  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    client_id: CLIENT_ID,
    code,
    redirect_uri: getRedirectUri(),
    code_verifier: verifier,
  });

  const response = await fetch(`${COGNITO_DOMAIN}/oauth2/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  if (!response.ok) {
    console.error('Falha ao trocar code por token:', await response.text());
    return false;
  }

  const data = (await response.json()) as TokenEndpointResponse;

  saveTokens({
    idToken: data.id_token,
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresAt: Date.now() + data.expires_in * 1000,
  });

  return true;
}

// Renova os tokens usando refresh_token quando próximo de expirar
async function refreshSession(
  refreshToken: string
): Promise<StoredTokens | null> {
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    try {
      assertAuthConfig();

      const body = new URLSearchParams({
        grant_type: 'refresh_token',
        client_id: CLIENT_ID,
        refresh_token: refreshToken,
      });

      const response = await fetch(`${COGNITO_DOMAIN}/oauth2/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
      });

      if (!response.ok) {
        clearLocalSession();
        return null;
      }

      const data = (await response.json()) as TokenEndpointResponse;

      const updated: StoredTokens = {
        idToken: data.id_token,
        accessToken: data.access_token,
        refreshToken: data.refresh_token ?? refreshToken,
        expiresAt: Date.now() + data.expires_in * 1000,
      };

      saveTokens(updated);
      return updated;
    } catch (error) {
      console.error('Erro de rede ao renovar sessão:', error);
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

// Retorna um JWT válido para enviar no header Authorization
export async function getAuthToken(): Promise<string | null> {
  const tokens = getStoredTokens();
  if (!tokens) return null;

  // Se falta menos de 60s para expirar, tenta renovar
  if (Date.now() >= tokens.expiresAt - 60_000) {
    if (!tokens.refreshToken) {
      clearLocalSession();
      return null;
    }
    const refreshed = await refreshSession(tokens.refreshToken);
    return refreshed?.idToken ?? null;
  }

  return tokens.idToken;
}

// Retorna os dados do usuário logado a partir do ID Token
export function getCurrentUser(): AuthUser | null {
  const tokens = getStoredTokens();
  if (!tokens) return null;

  const payload = decodeJwtPayload(tokens.idToken);
  if (!payload || typeof payload.sub !== 'string') return null;

  return {
    sub: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : '',
    name: typeof payload.name === 'string' ? payload.name : undefined,
  };
}

// Encerra a sessão local e no Cognito
export function logout(): void {
  clearLocalSession();

  if (!COGNITO_DOMAIN || !CLIENT_ID) return;

  const params = new URLSearchParams({
    client_id: CLIENT_ID,
    logout_uri: getRedirectUri(),
  });

  window.location.href = `${COGNITO_DOMAIN}/logout?${params.toString()}`;
}
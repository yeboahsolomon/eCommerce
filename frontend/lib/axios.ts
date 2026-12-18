import axios from 'axios';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api';

export const axiosInstance = axios.create({
  baseURL: API_URL,
  timeout: 15000, // 15 seconds global timeout for variable network conditions in Ghana
  withCredentials: true, // Send cookies with requests
  headers: {
    'Content-Type': 'application/json',
  },
});

let csrfToken: string | null = null;
let isFetchingCsrfToken = false;
let csrfTokenPromise: Promise<string> | null = null;

export const fetchCsrfToken = async () => {
  if (csrfToken) return csrfToken;
  
  if (isFetchingCsrfToken && csrfTokenPromise) {
    return csrfTokenPromise;
  }

  isFetchingCsrfToken = true;
  csrfTokenPromise = axios
    .get(`${API_URL}/csrf-token`, { withCredentials: true })
    .then((res) => {
      csrfToken = res.data.csrfToken;
      return csrfToken as string;
    })
    .catch((err) => {
      console.error('Failed to fetch CSRF token', err);
      return '';
    })
    .finally(() => {
      isFetchingCsrfToken = false;
    });

  return csrfTokenPromise;
};

/**
 * Pages built on the web server ask the API for every visitor from one
 * address. This key tells the API so, and it counts them apart from a single
 * visitor's requests (backend: rate-limit.middleware.ts). In the browser the
 * secret doesn't exist, and this never runs there.
 */
let webServerKeyPromise: Promise<string> | null = null;
export function webServerKey(): Promise<string> {
  webServerKeyPromise ??= (async () => {
    const secret = process.env.ADMIN_JWT_SECRET;
    if (!secret) return '';
    const text = new TextEncoder();
    const key = await crypto.subtle.importKey('raw', text.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const signature = await crypto.subtle.sign('HMAC', key, text.encode('web-server-requests'));
    return [...new Uint8Array(signature)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  })();
  return webServerKeyPromise;
}

// Request interceptor to attach CSRF token
axiosInstance.interceptors.request.use(async (config) => {
  const method = config.method?.toUpperCase();
  if (method === 'POST' || method === 'PUT' || method === 'DELETE' || method === 'PATCH') {
    const token = await fetchCsrfToken();
    if (token) {
      config.headers['X-CSRF-Token'] = token;
    }
  } else if (typeof window === 'undefined') {
    const key = await webServerKey();
    if (key) config.headers['X-Web-Server-Key'] = key;
  }
  return config;
});

// ─────────────────────────────────────────────────────────────
// Session renewal
//
// The access-token cookie lives 15 minutes. When a request comes back 401,
// ask the backend to rotate tokens using the refresh cookie and replay the
// request once. Concurrent 401s share a single refresh call. If renewal fails
// the session really is over: notify the app (AuthProvider registers a
// handler that signs the user out and sends them to login with a way back).
// ─────────────────────────────────────────────────────────────

/** Auth endpoints whose 401 means "bad credentials", not "session expired". */
const NO_REFRESH_PATHS = ['/auth/login', '/auth/register', '/auth/signup', '/auth/refresh', '/auth/refresh-token', '/auth/session', '/auth/logout', '/auth/google', '/auth/step-up', '/auth/verify-admin-otp'];

let refreshPromise: Promise<boolean> | null = null;
let onSessionExpired: (() => void) | null = null;

/** Called by AuthProvider; runs when a session cannot be renewed. */
export function setSessionExpiredHandler(handler: (() => void) | null) {
  onSessionExpired = handler;
}

function refreshSession(): Promise<boolean> {
  if (!refreshPromise) {
    refreshPromise = fetchCsrfToken()
      .then((token) =>
        axios.post(`${API_URL}/auth/refresh`, null, {
          withCredentials: true,
          headers: token ? { 'X-CSRF-Token': token } : {},
        }),
      )
      .then(() => true)
      .catch(() => false)
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

// Response interceptor for global error handling
axiosInstance.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    // Handle network timeouts gracefully
    if (error.code === 'ECONNABORTED' || error.message?.toLowerCase().includes('timeout')) {
      error.message = 'Network timeout. Please check your internet connection and try again.';
      return Promise.reject(error);
    }

    // Stale CSRF token (e.g. the CSRF cookie expired): fetch a new one and replay once
    if (
      error.response?.status === 403 &&
      error.response?.data?.error?.errorCode === 'CSRF_ERROR' &&
      originalRequest &&
      !originalRequest._csrfRetry
    ) {
      originalRequest._csrfRetry = true;
      csrfToken = null;
      const token = await fetchCsrfToken();
      if (token) originalRequest.headers['X-CSRF-Token'] = token;
      return axiosInstance(originalRequest);
    }

    const url: string = originalRequest?.url || '';
    // Admin requests use their own admin_token cookie; the storefront refresh
    // cannot renew them, so never run the storefront session flow for them.
    const isAuthEndpoint = url.startsWith('/admin') || NO_REFRESH_PATHS.some((p) => url.startsWith(p));

    if (error.response?.status === 401 && originalRequest && !originalRequest._retry && !isAuthEndpoint) {
      originalRequest._retry = true;
      const renewed = await refreshSession();
      if (renewed) {
        return axiosInstance(originalRequest);
      }
      onSessionExpired?.();
    }

    return Promise.reject(error);
  }
);

import axios, { type AxiosError, type InternalAxiosRequestConfig } from "axios";

let accessToken: string | null = null;
let onAuthFailure: (() => void) | null = null;
let refreshPromise: Promise<string> | null = null;

export const setAccessToken = (token: string | null) => {
  accessToken = token;
};
export const setAuthFailureHandler = (fn: () => void) => {
  onAuthFailure = fn;
};

export const api = axios.create({ baseURL: "/api/v1", withCredentials: true });

api.interceptors.request.use((config) => {
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`;
  return config;
});

const callRefresh = () => axios.post("/api/v1/auth/refresh", null, { withCredentials: true });

async function requestRefresh(): Promise<string> {
  let res;
  try {
    res = await callRefresh();
  } catch (err) {
    // Another tab rotated the cookie a moment ago, so the browser now holds the new
    // one. Retry once after a short pause.
    if (axios.isAxiosError(err) && err.response?.data?.error?.code === "REFRESH_RACE") {
      await new Promise((r) => setTimeout(r, 400));
      res = await callRefresh();
    } else {
      throw err;
    }
  }
  const token = res.data.data.accessToken as string;
  setAccessToken(token);
  return token;
}

// One refresh at a time: parallel 401s (and React StrictMode's double effect)
// share the same promise, so the rotating refresh token is only used once.
export function refreshAccessToken(): Promise<string> {
  refreshPromise ??= requestRefresh().finally(() => {
    refreshPromise = null;
  });
  return refreshPromise;
}

const NO_RETRY = ["/auth/login", "/auth/refresh", "/auth/logout"];

api.interceptors.response.use(
  (res) => res,
  async (error: AxiosError) => {
    const original = error.config as (InternalAxiosRequestConfig & { _retried?: boolean }) | undefined;
    const skip = NO_RETRY.some((p) => original?.url?.startsWith(p));

    if (error.response?.status === 401 && original && !original._retried && !skip) {
      original._retried = true;
      try {
        const token = await refreshAccessToken();
        original.headers.Authorization = `Bearer ${token}`;
        return api(original);
      } catch {
        setAccessToken(null);
        onAuthFailure?.();
      }
    }
    return Promise.reject(error);
  }
);
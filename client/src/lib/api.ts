import axios, { type InternalAxiosRequestConfig } from "axios";

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL ?? "http://localhost:4000",
});

// --- Cold starts ---------------------------------------------------------------------------
// The free hosting plan puts the API to sleep when nobody uses it, and the first request then
// takes up to a minute. When a request is slow and the server hasn't answered anything lately,
// we say so (ServerWakeNotice) instead of leaving people staring at a spinner.
const SLOW_MS = 3000;
const RECENTLY_AWAKE_MS = 10 * 60 * 1000; // a slow request soon after an answer is just slow, not asleep

let waking = false;
let lastAnswerAt = 0;
const pending = new Map<number, ReturnType<typeof setTimeout>>();
let nextId = 0;
const wakeListeners = new Set<() => void>();

function setWaking(next: boolean) {
  if (waking === next) return;
  waking = next;
  wakeListeners.forEach((l) => l());
}

export const isServerWaking = () => waking;
export function subscribeToServerWaking(listener: () => void) {
  wakeListeners.add(listener);
  return () => wakeListeners.delete(listener);
}

type Tracked = InternalAxiosRequestConfig & { trackId?: number };

function startTracking(config: Tracked) {
  const id = nextId++;
  config.trackId = id;
  pending.set(
    id,
    setTimeout(() => {
      if (Date.now() - lastAnswerAt > RECENTLY_AWAKE_MS) setWaking(true);
    }, SLOW_MS)
  );
}

function stopTracking(config: Tracked | undefined, answered: boolean) {
  if (config?.trackId !== undefined) {
    clearTimeout(pending.get(config.trackId));
    pending.delete(config.trackId);
  }
  if (answered) lastAnswerAt = Date.now();
  // any answer means the server is up; with nothing left waiting there's nothing to explain either
  if (answered || pending.size === 0) setWaking(false);
}

// Called when the login page opens: starts the server booting while the visitor reads the page.
export function wakeServer() {
  api.get("/health").catch(() => {}); // failures don't matter here
}

// attach the saved token to every request, and time it
api.interceptors.request.use((config) => {
  const token = localStorage.getItem("token");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  startTracking(config);
  return config;
});

api.interceptors.response.use(
  (response) => {
    stopTracking(response.config, true);
    return response;
  },
  (error) => {
    stopTracking(error.config, Boolean(error.response)); // an error response is still an answer
    return Promise.reject(error);
  }
);

// a 401 on any other request means the saved token has expired or is invalid:
// clear it and send the user back to log in
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const isAuthRequest = error.config?.url?.startsWith("/auth/"); // there a 401 just means a wrong password
    if (error.response?.status === 401 && !isAuthRequest) {
      localStorage.removeItem("token");
      localStorage.removeItem("user");
      if (window.location.pathname !== "/login") {
        window.location.replace("/login?expired=1"); // full reload also resets the auth state
      }
    }
    return Promise.reject(error);
  }
);
const tokenKey = "planwise_access_token";
const noticeKey = "planwise-admin-expired";
export const expiredMessage = "Your admin session has expired. Please sign in again.";
const activityKey = "planwise-admin-last-active";

const RECOVERY_OR_AUTH_PATHS = new Set([
  "/auth/forgot-password",
  "/forgot-password",
  "/auth/signin",
  "/auth/signup",
  "/signup",
  "/employee/forgot-password",
  "/employee/reset-password",
  "/employee/login",
]);

function normalizePathname(rawPath = window.location.pathname) {
  if (!rawPath || rawPath === "/") return "/";
  return rawPath.replace(/\/+$/, "") || "/";
}

function isAuthOrRecoveryRoute(pathname = normalizePathname()) {
  return RECOVERY_OR_AUTH_PATHS.has(pathname);
}

function idleDeadline() {
  let minutes = 60;
  try {
    const config = JSON.parse(localStorage.getItem("planwise-settings") || "{}");
    const value = Number(config?.sessionTimeout);
    if ([30, 60, 120].includes(value)) minutes = value;
  } catch { /* Use the Settings page default. */ }
  const last = Number(localStorage.getItem(activityKey));
  return last > 0 ? last + minutes * 60000 : Infinity;
}

export function sessionDue(token) {
  return !token || Math.min(expiryTime(token), idleDeadline()) <= Date.now();
}

export function recordLogin() {
  clearLoginNotice();
  localStorage.setItem(activityKey, String(Date.now()));
}

const pending = new Map();
let redirecting = false;

export function loginNotice() {
  if (isAuthOrRecoveryRoute()) return "";
  return sessionStorage.getItem(noticeKey) === "1" ? expiredMessage : "";
}

export function clearLoginNotice() {
  sessionStorage.removeItem(noticeKey);
}

export function endAdminSession(expired = false) {
  const currentPath = normalizePathname();
  const skipRedirect = isAuthOrRecoveryRoute(currentPath);

  if (redirecting) return;
  redirecting = true;
  pending.clear();
  localStorage.removeItem(tokenKey);
  localStorage.removeItem(activityKey);
  localStorage.removeItem("planwise-admin-auth");
  sessionStorage.removeItem("planwise-admin-auth");

  if (skipRedirect) {
    clearLoginNotice();
    redirecting = false;
    return;
  }

  if (expired) sessionStorage.setItem(noticeKey, "1");
  else clearLoginNotice();
  window.location.replace("/admin/login");
}

// Only used for scheduling the UI. The server still validates every request.
export function expiryTime(token) {
  try {
    const data = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const { exp } = JSON.parse(atob(data));
    if (Number.isFinite(exp) && Number.isFinite(exp * 1000)) return exp * 1000;
  } catch {
    // Opaque tokens are handled through the API's 401 response.
  }
  return Infinity;
}

export function watchAdminSession() {
  const token = localStorage.getItem(tokenKey);
  const deadline = expiryTime(token);
  let timer;
  function check() {
    clearTimeout(timer);
    if (isAuthOrRecoveryRoute()) return;
    const current = localStorage.getItem(tokenKey);
    if (!current) return endAdminSession(true);
    if (current !== token) return window.location.reload();
    const remaining = Math.min(deadline, idleDeadline()) - Date.now();
    if (remaining <= 0) return endAdminSession(true);
    if (Number.isFinite(remaining)) timer = setTimeout(check, Math.min(remaining, 2147483647));
  }
  let seen = 0;
  function touch() {
    const now = Date.now();
    if (now - seen < 1000) return;
    seen = now;
    if (isAuthOrRecoveryRoute()) return;
    if (sessionDue(token) || localStorage.getItem(tokenKey) !== token) return check();
    localStorage.setItem(activityKey, String(now));
    check();
  }
  const events = ["pointerdown", "keydown", "wheel", "touchstart", "pointermove"];
  for (const event of events) window.addEventListener(event, touch, { passive: true });
  if (token && !localStorage.getItem(activityKey)) localStorage.setItem(activityKey, String(Date.now()));
  check();
  window.addEventListener("admin-settings-updated", check);
  window.addEventListener("storage", check);
  window.addEventListener("pageshow", check);
  document.addEventListener("visibilitychange", check);
  return () => {
    clearTimeout(timer);
    for (const event of events) window.removeEventListener(event, touch);
    window.removeEventListener("admin-settings-updated", check);
    window.removeEventListener("storage", check);
    window.removeEventListener("pageshow", check);
    document.removeEventListener("visibilitychange", check);
  };
}

export async function adminFetch(url, options = {}) {
  const currentPath = normalizePathname();
  if (!currentPath.startsWith("/admin") || currentPath === "/admin/login") {
    return fetch(url, options);
  }
  const token = localStorage.getItem(tokenKey);
  if (sessionDue(token)) {
    endAdminSession(true);
    throw new Error(expiredMessage);
  }
  const method = (options.method || "GET").toUpperCase();
  // Share only simultaneous identical reads. Never persist responses or reuse writes.
  const share = method === "GET" && !options.signal;
  if (method !== "GET") pending.clear();
  const key = share && JSON.stringify([url, [...new Headers(options.headers)]]);
  let task = share && pending.get(key);
  if (!task) {
    task = fetch(url, options);
    if (share) pending.set(key, task);
  }
  try {
    const response = await task;
    if (localStorage.getItem(tokenKey) !== token) throw new Error("Session changed.");
    if (response.status === 401) {
      endAdminSession(true);
      throw new Error(expiredMessage);
    }
    return share ? response.clone() : response;
  } finally {
    if (share && pending.get(key) === task) pending.delete(key);
  }
}
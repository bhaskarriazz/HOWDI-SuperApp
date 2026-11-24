import { useCallback, useEffect, useMemo, useState } from "react";
import FounderOnboardingHome from "./FounderOnboardingHome.jsx";
import { authApiBase, createFounderAuthClient, sanitizePublicUser } from "./founderAuthApi.mjs";

export const FOUNDER_ROUTES = Object.freeze({
  splash: "/start",
  welcome: "/welcome",
  signup: "/auth/signup",
  login: "/auth/login",
  otp: "/auth/verify",
  pillars: "/onboarding/pillars",
  companion: "/onboarding/companion",
  pass: "/onboarding/pass",
  home: "/home",
});

const SCREEN_BY_PATH = Object.freeze(Object.fromEntries(Object.entries(FOUNDER_ROUTES).map(([screen, path]) => [path, screen])));
const SESSION_REQUIRED = new Set(["pillars", "companion", "pass", "home"]);

// Verification state is intentionally ephemeral. A reload must return to login
// instead of rendering an OTP form without its pending signup/session handle.
export const founderScreenForPath = (path = "") => path === FOUNDER_ROUTES.otp ? "login" : SCREEN_BY_PATH[path] || null;
export const founderPathForScreen = (screen) => FOUNDER_ROUTES[screen] || null;
export const isFounderRoute = (path = "") => Boolean(founderScreenForPath(path));

function readSession() {
  try {
    const token = localStorage.getItem("howdiSessionToken") || "";
    const rawUser = JSON.parse(localStorage.getItem("howdiUser") || "null");
    return token && rawUser ? { token, user: sanitizePublicUser(rawUser) } : null;
  } catch {
    return null;
  }
}

function readTheme() {
  try { return localStorage.getItem("howdiThemeV3") === "dark" ? "dark" : "light"; }
  catch { return "light"; }
}

export default function FounderAuthV3Adapter({ initialScreen, onNavigate, onOpenNative }) {
  const [session, setSession] = useState(readSession);
  const [preferences, setPreferences] = useState(null);
  const protectedRouteWithoutSession = SESSION_REQUIRED.has(initialScreen) && !session?.token;
  const apiBase = import.meta.env?.VITE_API_BASE_URL || authApiBase();
  const api = useMemo(() => createFounderAuthClient({ baseUrl: apiBase }), [apiBase]);

  const authClient = useMemo(() => ({
    login: (identifier, password) => api.login(identifier, password),
    phoneCapabilities: () => api.phoneCapabilities(),
    startSignup: phone => api.startSignup(phone),
    phoneCode: phone => api.phoneCode(phone),
    emailCode: email => api.emailCode(email),
    verifySignup: (signupToken, code) => api.verifySignup(signupToken, code),
    completeSignup: (signupToken, name, password) => api.completeSignup(signupToken, name, password),
    verifyEmail: (email, code, name) => api.verifyEmail(email, code, name),
    verifyPhone: (phone, code) => api.verifyPhone(phone, code),
    resendSignup: signupToken => api.resendSignup(signupToken),
    setUsername: username => session?.token
      ? api.setUsername(session.token, username)
      : Promise.reject(new Error("Sign in again before setting your public username.")),
    passkeyLogin: () => api.passkeyLogin(),
    googleUrl: () => api.googleUrl(),
  }), [api, session?.token]);

  const navigate = useCallback((screen, options) => {
    if (SESSION_REQUIRED.has(screen) && !readSession()?.token) {
      onNavigate?.("login", { replace: true });
      return;
    }
    onNavigate?.(screen, options);
  }, [onNavigate]);

  useEffect(() => {
    if (protectedRouteWithoutSession) onNavigate?.("login", { replace: true });
  }, [onNavigate, protectedRouteWithoutSession]);

  const acceptSession = useCallback(async (result) => {
    if (!result?.token || !result?.user) return { ok: false, message: "HOWDI did not return a valid account session." };
    const next = { token: String(result.token), user: sanitizePublicUser(result.user) };
    try {
      localStorage.setItem("howdiSessionToken", next.token);
      localStorage.setItem("howdiUser", JSON.stringify(next.user));
    } catch {
      return { ok: false, message: "This browser could not save the HOWDI session securely." };
    }
    setSession(next);
    setPreferences(null);
    window.dispatchEvent(new Event("howdi:auth-change"));
    return { ok: true };
  }, []);

  const savePreferences = useCallback(async (next) => {
    if (!session?.token) return { ok: false, message: "Sign in again before saving account preferences." };
    const result = await api.saveHomePreferences(session.token, next);
    if (result?.status === "error") return { ok: false, message: result.message || "HOWDI did not confirm these preferences." };
    setPreferences({ selectedPillars: next.selectedPillars, aura: next.aura, nickname: next.nickname });
    return { ok: true };
  }, [api, session?.token]);

  const signOut = useCallback(() => {
    const closingToken = session?.token;
    // Close the local account boundary synchronously. A slow/rejected revoke
    // request must not leave the previous account's Home visible.
    try {
      localStorage.removeItem("howdiSessionToken");
      localStorage.removeItem("howdiUser");
      sessionStorage.removeItem("howdiSignupToken");
    } catch { /* local logout still clears React state */ }
    setSession(null);
    setPreferences(null);
    window.dispatchEvent(new Event("howdi:auth-change"));
    onNavigate?.("login", { replace: true });
    if (closingToken) void api.logout(closingToken).catch(() => {});
  }, [api, onNavigate, session?.token]);

  useEffect(() => {
    const refresh = () => {
      const next = readSession();
      setSession(next);
      if (!next && SESSION_REQUIRED.has(initialScreen)) onNavigate?.("login", { replace: true });
    };
    window.addEventListener("howdi:auth-change", refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener("howdi:auth-change", refresh);
      window.removeEventListener("storage", refresh);
    };
  }, [initialScreen, onNavigate]);

  useEffect(() => {
    if (!session?.token) { setPreferences(null); return undefined; }
    const requestToken = session.token;
    const controller = new AbortController();
    api.getHomePreferences(requestToken, { signal: controller.signal })
      .then(result => {
        if (controller.signal.aborted || readSession()?.token !== requestToken) return;
        setPreferences(result.preferences || null);
      })
      .catch(() => {
        if (!controller.signal.aborted && readSession()?.token === requestToken) setPreferences(null);
      });
    return () => controller.abort();
  }, [api, session?.token]);

  return <FounderOnboardingHome
    session={session}
    authClient={authClient}
    preferences={preferences}
    onSessionChange={acceptSession}
    onRequestSignOut={signOut}
    onOpenNative={onOpenNative}
    onGuestExplore={() => onOpenNative?.("connect")}
    onSavePreferences={savePreferences}
    initialScreen={protectedRouteWithoutSession ? "login" : initialScreen}
    initialTheme={readTheme()}
    onNavigate={navigate}
  />;
}

import React, { createContext, useContext, useState, useEffect, useCallback } from "react";
import api, { isTokenExpired, terminateSession } from "../services/apiClient";
import {
  AUTH_CHANGED_EVENT,
  AUTH_KEYS,
  clearAuthStorage,
  ensureTabOwnership,
  getAuthRole,
  getAuthSessionId,
  getAuthSnapshot,
  getAuthToken,
  getAuthUserId,
  getStoredPermissions,
  getStoredPlatformPermissions,
  getStoredUser,
  migrateLegacyAuthStorage,
  setAuthFlashMessage,
  setAuthSession,
  UNVERIFIABLE_SESSION_MESSAGE,
} from "../utils/authStorage";

function readStoredSchoolEntitlements() {
  try {
    if (typeof window === "undefined" || !window.localStorage) return null;
    const stored = window.localStorage.getItem("schoolEntitlements");
    return stored ? JSON.parse(stored) : null;
  } catch {
    return null;
  }
}

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => getAuthToken());
  const [role, setRole] = useState(() => getAuthRole());
  const [user, setUser] = useState(() => getStoredUser());
  const [permissions, setPermissions] = useState(() => getStoredPermissions());
  const [platformPermissions, setPlatformPermissions] = useState(() =>
    getStoredPlatformPermissions()
  );
  const [schoolEntitlements, setSchoolEntitlements] = useState(() =>
    readStoredSchoolEntitlements()
  );
  const [sessionId, setSessionId] = useState(() => getAuthSessionId());
  const [userIdState, setUserIdState] = useState(() => getAuthUserId());
  const [authReady, setAuthReady] = useState(false);

  const syncFromTabStorage = useCallback(() => {
    const snapshot = getAuthSnapshot();
    setToken(snapshot.token);
    setRole(snapshot.role);
    setUser(snapshot.user);
    setPermissions(snapshot.permissions || []);
    setPlatformPermissions(snapshot.platformPermissions);
    setSchoolEntitlements(readStoredSchoolEntitlements());
    setSessionId(snapshot.sessionId);
    setUserIdState(snapshot.userId);
  }, []);

  useEffect(() => {
    // Legacy global auth keys are removed once; they are never read again.
    migrateLegacyAuthStorage();

    let cancelled = false;

    ensureTabOwnership()
      .then((owned) => {
        if (cancelled) return;
        if (!owned) {
          syncFromTabStorage();
        }
        setAuthReady(true);
      })
      .catch(() => {
        if (cancelled) return;
        clearAuthStorage();
        setAuthFlashMessage(UNVERIFIABLE_SESSION_MESSAGE);
        syncFromTabStorage();
        setAuthReady(true);
      });

    return () => {
      cancelled = true;
    };
  }, [syncFromTabStorage]);

  useEffect(() => {
    const syncEntitlementsOnly = () => {
      setSchoolEntitlements(readStoredSchoolEntitlements());
    };
    window.addEventListener(AUTH_CHANGED_EVENT, syncFromTabStorage);
    window.addEventListener("auth-session-updated", syncFromTabStorage);
    window.addEventListener("storage", syncEntitlementsOnly);
    return () => {
      window.removeEventListener(AUTH_CHANGED_EVENT, syncFromTabStorage);
      window.removeEventListener("auth-session-updated", syncFromTabStorage);
      window.removeEventListener("storage", syncEntitlementsOnly);
    };
  }, [syncFromTabStorage]);

  // Keep school entitlements and admin permissions fresh from backend for non-superadmin sessions
  useEffect(() => {
    if (!authReady || !token || isTokenExpired(token) || String(role || "").toLowerCase() === "superadmin") {
      return;
    }
    let cancelled = false;
    api
      .get("/auth/entitlements")
      .then((res) => {
        if (cancelled || !res?.data?.success) return;
        const { schoolEntitlements: freshEnt, platformPermissions: freshPerms } = res.data;
        if (freshEnt && typeof freshEnt === "object") {
          try {
            window.localStorage.setItem("schoolEntitlements", JSON.stringify(freshEnt));
          } catch (_) {}
          setSchoolEntitlements(freshEnt);
        }
        if (String(role || "").toLowerCase() === "admin" && Array.isArray(freshPerms)) {
          try {
            window.sessionStorage.setItem(
              AUTH_KEYS.platformPermissions,
              JSON.stringify(freshPerms)
            );
          } catch (_) {}
          setPlatformPermissions(freshPerms);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [authReady, token, role]);

  const login = useCallback((authData) => {
    const snapshot = setAuthSession(authData);
    const newSchoolEnt = authData?.schoolEntitlements;

    try {
      if (typeof window !== "undefined" && window.localStorage) {
        if (newSchoolEnt && typeof newSchoolEnt === "object") {
          window.localStorage.setItem("schoolEntitlements", JSON.stringify(newSchoolEnt));
        } else {
          window.localStorage.removeItem("schoolEntitlements");
        }
      }
      if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
        window.dispatchEvent(new Event("auth-session-updated"));
      }
    } catch (_) {}

    setToken(snapshot.token);
    setRole(snapshot.role);
    setUser(snapshot.user);
    setPermissions(snapshot.permissions || []);
    setPlatformPermissions(snapshot.platformPermissions);
    setSchoolEntitlements(newSchoolEnt && typeof newSchoolEnt === "object" ? newSchoolEnt : null);
    setSessionId(snapshot.sessionId);
    setUserIdState(snapshot.userId);
  }, []);

  const logout = useCallback((message) => {
    terminateSession(message);
    setToken(null);
    setRole(null);
    setUser(null);
    setPermissions([]);
    setPlatformPermissions(null);
    setSchoolEntitlements(null);
    setSessionId(null);
    setUserIdState(null);
  }, []);

  const isAuthenticated = Boolean(token && !isTokenExpired(token));

  const value = {
    token,
    role,
    user,
    permissions,
    platformPermissions,
    schoolEntitlements,
    sessionId,
    userId: userIdState,
    isAuthenticated,
    authReady,
    isSuperAdmin: role === "superadmin",
    isAdmin: role === "admin",
    login,
    logout,
    syncFromStorage: syncFromTabStorage,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    const snapshot = getAuthSnapshot();
    const schoolEntitlements = readStoredSchoolEntitlements();
    return {
      ...snapshot,
      schoolEntitlements,
      isAuthenticated: Boolean(snapshot.token && !isTokenExpired(snapshot.token)),
      authReady: true,
      isSuperAdmin: snapshot.role === "superadmin",
      isAdmin: snapshot.role === "admin",
      login: () => {},
      logout: () => {
        clearAuthStorage();
        terminateSession();
      },
      syncFromStorage: () => {},
    };
  }
  return context;
}

export default AuthContext;

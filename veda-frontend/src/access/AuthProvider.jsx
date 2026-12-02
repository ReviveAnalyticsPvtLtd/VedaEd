import React, { createContext, useContext, useState, useEffect, useCallback } from "react";
<<<<<<< HEAD
import { isTokenExpired, terminateSession } from "../services/apiClient";
import {
  AUTH_CHANGED_EVENT,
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
=======
import api, { isTokenExpired, terminateSession } from "../services/apiClient";
>>>>>>> cfccd88 (fix: resolve 9 VedaSchool functional and UI issues)

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
<<<<<<< HEAD
  const [token, setToken] = useState(() => getAuthToken());
  const [role, setRole] = useState(() => getAuthRole());
  const [user, setUser] = useState(() => getStoredUser());
  const [permissions, setPermissions] = useState(() => getStoredPermissions());
  const [platformPermissions, setPlatformPermissions] = useState(() =>
    getStoredPlatformPermissions()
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
    window.addEventListener(AUTH_CHANGED_EVENT, syncFromTabStorage);
    return () => window.removeEventListener(AUTH_CHANGED_EVENT, syncFromTabStorage);
  }, [syncFromTabStorage]);
=======
  const [token, setToken] = useState(() => localStorage.getItem("token"));
  const [role, setRole] = useState(() => localStorage.getItem("role"));
  const [user, setUser] = useState(() => {
    try {
      const stored = localStorage.getItem("user");
      return stored ? JSON.parse(stored) : null;
    } catch {
      return null;
    }
  });
  const [permissions, setPermissions] = useState(() => {
    try {
      const stored = localStorage.getItem("permissions");
      return stored ? JSON.parse(stored) : [];
    } catch {
      return [];
    }
  });
  const [platformPermissions, setPlatformPermissions] = useState(() => {
    try {
      const stored = localStorage.getItem("platformPermissions");
      return stored ? JSON.parse(stored) : null;
    } catch {
      return null;
    }
  });
  const [schoolEntitlements, setSchoolEntitlements] = useState(() => {
    try {
      const stored = localStorage.getItem("schoolEntitlements");
      return stored ? JSON.parse(stored) : null;
    } catch {
      return null;
    }
  });

  // Sync state with localStorage if changes occur
  const syncFromStorage = useCallback(() => {
    const currentToken = localStorage.getItem("token");
    setToken(currentToken);
    setRole(localStorage.getItem("role"));

    try {
      const u = localStorage.getItem("user");
      setUser(u ? JSON.parse(u) : null);
    } catch {
      setUser(null);
    }

    try {
      const p = localStorage.getItem("permissions");
      setPermissions(p ? JSON.parse(p) : []);
    } catch {
      setPermissions([]);
    }

    try {
      const pp = localStorage.getItem("platformPermissions");
      setPlatformPermissions(pp ? JSON.parse(pp) : null);
    } catch {
      setPlatformPermissions(null);
    }

    try {
      const se = localStorage.getItem("schoolEntitlements");
      setSchoolEntitlements(se ? JSON.parse(se) : null);
    } catch {
      setSchoolEntitlements(null);
    }
  }, []);

  useEffect(() => {
    window.addEventListener("storage", syncFromStorage);
    window.addEventListener("auth-session-updated", syncFromStorage);
    return () => {
      window.removeEventListener("storage", syncFromStorage);
      window.removeEventListener("auth-session-updated", syncFromStorage);
    };
  }, [syncFromStorage]);
>>>>>>> cfccd88 (fix: resolve 9 VedaSchool functional and UI issues)

  // Keep school entitlements and admin permissions fresh from backend for non-superadmin sessions
  useEffect(() => {
    if (!token || isTokenExpired(token) || String(role || "").toLowerCase() === "superadmin") {
      return;
    }
    let cancelled = false;
    api
      .get("/auth/entitlements")
      .then((res) => {
        if (cancelled || !res?.data?.success) return;
        const { schoolEntitlements: freshEnt, platformPermissions: freshPerms } = res.data;
        if (freshEnt && typeof freshEnt === "object") {
          localStorage.setItem("schoolEntitlements", JSON.stringify(freshEnt));
          setSchoolEntitlements(freshEnt);
        }
        if (String(role || "").toLowerCase() === "admin" && Array.isArray(freshPerms)) {
          localStorage.setItem("platformPermissions", JSON.stringify(freshPerms));
          setPlatformPermissions(freshPerms);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [token, role]);

  const login = useCallback((authData) => {
<<<<<<< HEAD
    const snapshot = setAuthSession(authData);

    setToken(snapshot.token);
    setRole(snapshot.role);
    setUser(snapshot.user);
    setPermissions(snapshot.permissions || []);
    setPlatformPermissions(snapshot.platformPermissions);
    setSessionId(snapshot.sessionId);
    setUserIdState(snapshot.userId);
=======
    const {
      token: newToken,
      refreshToken,
      role: newRole,
      permissions: newPerms,
      platformPermissions: newPlatformPerms,
      schoolEntitlements: newSchoolEnt,
      user: newUser,
    } = authData;

    localStorage.setItem("token", newToken);
    if (refreshToken) {
      localStorage.setItem("refreshToken", refreshToken);
    } else {
      localStorage.removeItem("refreshToken");
    }
    localStorage.setItem("role", newRole);
    localStorage.setItem("permissions", JSON.stringify(newPerms || []));
    localStorage.setItem("user", JSON.stringify(newUser));

    if (newRole === "admin" && newPlatformPerms) {
      localStorage.setItem("platformPermissions", JSON.stringify(newPlatformPerms));
    } else {
      localStorage.removeItem("platformPermissions");
    }

    if (newSchoolEnt && typeof newSchoolEnt === "object") {
      localStorage.setItem("schoolEntitlements", JSON.stringify(newSchoolEnt));
    } else {
      localStorage.removeItem("schoolEntitlements");
    }

    setToken(newToken);
    setRole(newRole);
    setUser(newUser);
    setPermissions(newPerms || []);
    setPlatformPermissions(newPlatformPerms || null);
    setSchoolEntitlements(newSchoolEnt || null);
>>>>>>> cfccd88 (fix: resolve 9 VedaSchool functional and UI issues)
  }, []);

  const logout = useCallback((message) => {
    terminateSession(message);
    setToken(null);
    setRole(null);
    setUser(null);
    setPermissions([]);
    setPlatformPermissions(null);
<<<<<<< HEAD
    setSessionId(null);
    setUserIdState(null);
=======
    setSchoolEntitlements(null);
>>>>>>> cfccd88 (fix: resolve 9 VedaSchool functional and UI issues)
  }, []);

  const isAuthenticated = Boolean(token && !isTokenExpired(token));

  const value = {
    token,
    role,
    user,
    permissions,
    platformPermissions,
<<<<<<< HEAD
    sessionId,
    userId: userIdState,
=======
    schoolEntitlements,
>>>>>>> cfccd88 (fix: resolve 9 VedaSchool functional and UI issues)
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
<<<<<<< HEAD
    const snapshot = getAuthSnapshot();
    return {
      ...snapshot,
      isAuthenticated: Boolean(snapshot.token && !isTokenExpired(snapshot.token)),
      authReady: true,
      isSuperAdmin: snapshot.role === "superadmin",
      isAdmin: snapshot.role === "admin",
=======
    // Provide a safe fallback reading directly from localStorage if called outside provider
    const token = localStorage.getItem("token");
    const role = localStorage.getItem("role");
    let user = null;
    let permissions = [];
    let platformPermissions = null;
    let schoolEntitlements = null;

    try {
      user = JSON.parse(localStorage.getItem("user") || "null");
      permissions = JSON.parse(localStorage.getItem("permissions") || "[]");
      platformPermissions = JSON.parse(localStorage.getItem("platformPermissions") || "null");
      schoolEntitlements = JSON.parse(localStorage.getItem("schoolEntitlements") || "null");
    } catch {}

    return {
      token,
      role,
      user,
      permissions,
      platformPermissions,
      schoolEntitlements,
      isAuthenticated: Boolean(token && !isTokenExpired(token)),
      isSuperAdmin: role === "superadmin",
      isAdmin: role === "admin",
>>>>>>> cfccd88 (fix: resolve 9 VedaSchool functional and UI issues)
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

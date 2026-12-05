import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useRef,
} from "react";
import { isTokenExpired, terminateSession } from "../services/apiClient";
import { accessAPI } from "../services/accessAPI";
import { diffPlatformPermissions } from "./permissionDiff";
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
  getStoredPlatformPermissionsVersion,
  getStoredUser,
  migrateLegacyAuthStorage,
  setAuthFlashMessage,
  setAuthSession,
  setStoredPlatformPermissionsVersion,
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

const PERMISSION_REVISION_POLL_MS = 30 * 1000;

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
  const [permissionChangeNotice, setPermissionChangeNotice] = useState(null);

  const permissionVersionRef = useRef(getStoredPlatformPermissionsVersion());
  const permissionChangeNoticeRef = useRef(null);
  const revisionCheckInFlightRef = useRef(false);
  const accessSyncReadyRef = useRef(false);

  const publishPermissionChangeNotice = useCallback((notice) => {
    permissionChangeNoticeRef.current = notice;
    setPermissionChangeNotice(notice);
  }, []);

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
    permissionVersionRef.current = snapshot.platformPermissionsVersion ?? null;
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
    const normRole = String(role || "").toLowerCase();
    if (!authReady || !token || isTokenExpired(token) || normRole === "superadmin") {
      accessSyncReadyRef.current = false;
      return;
    }

    let cancelled = false;
    accessSyncReadyRef.current = false;

    accessAPI
      .getEntitlements()
      .then((data) => {
        if (cancelled || !data?.success) return;
        const { schoolEntitlements: freshEnt, platformPermissions: freshPerms } = data;
        if (freshEnt && typeof freshEnt === "object") {
          try {
            window.localStorage.setItem("schoolEntitlements", JSON.stringify(freshEnt));
          } catch (_) {}
          setSchoolEntitlements(freshEnt);
        }
        if (normRole === "admin" && Array.isArray(freshPerms)) {
          try {
            window.sessionStorage.setItem(
              AUTH_KEYS.platformPermissions,
              JSON.stringify(freshPerms)
            );
          } catch (_) {}
          setPlatformPermissions(freshPerms);
        }
        if (normRole === "admin" && data.platformPermissionsVersion != null) {
          const version = Number(data.platformPermissionsVersion);
          if (Number.isFinite(version)) {
            permissionVersionRef.current = version;
            setStoredPlatformPermissionsVersion(version);
          }
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) accessSyncReadyRef.current = true;
      });

    return () => {
      cancelled = true;
    };
  }, [authReady, token, role]);

  useEffect(() => {
    const normRole = String(role || "").toLowerCase();
    if (!authReady || !token || isTokenExpired(token) || normRole !== "admin") {
      return;
    }

    let cancelled = false;

    const checkRevision = async () => {
      if (cancelled || revisionCheckInFlightRef.current) return;
      if (!accessSyncReadyRef.current) return;
      if (
        typeof document !== "undefined" &&
        document.visibilityState === "hidden"
      ) {
        return;
      }

      revisionCheckInFlightRef.current = true;
      try {
        const data = await accessAPI.getAccessRevision();
        if (cancelled || !data?.success) return;

        const latestVersion = Number(data.platformPermissionsVersion);
        if (!Number.isFinite(latestVersion)) return;

        const acknowledgedVersion = permissionVersionRef.current;
        if (acknowledgedVersion === null || acknowledgedVersion === undefined) {
          permissionVersionRef.current = latestVersion;
          setStoredPlatformPermissionsVersion(latestVersion);
          return;
        }

        if (latestVersion === acknowledgedVersion) return;
        if (latestVersion < acknowledgedVersion) {
          permissionVersionRef.current = latestVersion;
          setStoredPlatformPermissionsVersion(latestVersion);
          return;
        }

        // Do not stack notices while one is already on screen.
        if (permissionChangeNoticeRef.current) return;

        const entitlements = await accessAPI.getEntitlements();
        if (cancelled || !entitlements?.success) return;

        const freshPerms = Array.isArray(entitlements.platformPermissions)
          ? entitlements.platformPermissions
          : [];
        const returnedVersion = Number(
          entitlements.platformPermissionsVersion ?? latestVersion
        );
        if (
          !Number.isFinite(returnedVersion) ||
          returnedVersion <= acknowledgedVersion
        ) {
          return;
        }

        const { added, removed } = diffPlatformPermissions(
          getStoredPlatformPermissions() || [],
          freshPerms
        );

        publishPermissionChangeNotice({
          platformPermissionsVersion: returnedVersion,
          platformPermissionsUpdatedAt:
            entitlements.platformPermissionsUpdatedAt || null,
          added,
          removed,
        });
      } catch (_) {
        // Transient network errors are retried on the next interval/focus.
      } finally {
        revisionCheckInFlightRef.current = false;
      }
    };

    const checkWhenVisible = () => {
      if (
        typeof document === "undefined" ||
        document.visibilityState === "visible"
      ) {
        checkRevision();
      }
    };

    const intervalId = window.setInterval(
      checkRevision,
      PERMISSION_REVISION_POLL_MS
    );
    window.addEventListener("focus", checkRevision);
    document.addEventListener("visibilitychange", checkWhenVisible);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      window.removeEventListener("focus", checkRevision);
      document.removeEventListener("visibilitychange", checkWhenVisible);
    };
  }, [authReady, token, role, publishPermissionChangeNotice]);

  const dismissPermissionChangeNotice = useCallback(() => {
    const notice = permissionChangeNoticeRef.current;
    if (notice?.platformPermissionsVersion != null) {
      const acknowledgedVersion = Number(notice.platformPermissionsVersion);
      if (Number.isFinite(acknowledgedVersion)) {
        permissionVersionRef.current = acknowledgedVersion;
        setStoredPlatformPermissionsVersion(acknowledgedVersion);
      }
    }
    publishPermissionChangeNotice(null);
  }, [publishPermissionChangeNotice]);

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
    permissionVersionRef.current = snapshot.platformPermissionsVersion ?? null;
    accessSyncReadyRef.current = false;
    publishPermissionChangeNotice(null);
  }, [publishPermissionChangeNotice]);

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
    permissionVersionRef.current = null;
    permissionChangeNoticeRef.current = null;
    accessSyncReadyRef.current = false;
    setPermissionChangeNotice(null);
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
    permissionChangeNotice,
    dismissPermissionChangeNotice,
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
      permissionChangeNotice: null,
      dismissPermissionChangeNotice: () => {},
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

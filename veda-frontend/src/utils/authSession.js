import config from "../config";
import { clearAuthStorage, getAuthRole, getAuthToken } from "./authStorage";

<<<<<<< HEAD
export {
  getAuthToken,
  getRefreshToken,
  isTokenExpired,
  getAuthRole,
  getStoredUser,
  getAuthSessionId,
  getAuthUserId,
  setAuthSession as saveAuthSession,
} from "./authStorage";
=======
/**
 * Persists auth session consistently with the main Login page.
 */
export function saveAuthSession({
  token,
  refreshToken,
  role,
  permissions,
  platformPermissions,
  schoolEntitlements,
  user,
}) {
  localStorage.setItem("token", token);
  localStorage.setItem("role", role);
  localStorage.setItem("permissions", JSON.stringify(permissions || []));
  localStorage.setItem("user", JSON.stringify(user));

  if (refreshToken) {
    localStorage.setItem("refreshToken", refreshToken);
  }

  if (role === "admin" && platformPermissions) {
    localStorage.setItem("platformPermissions", JSON.stringify(platformPermissions));
  } else {
    localStorage.removeItem("platformPermissions");
  }

  if (schoolEntitlements && typeof schoolEntitlements === "object") {
    localStorage.setItem("schoolEntitlements", JSON.stringify(schoolEntitlements));
  } else {
    localStorage.removeItem("schoolEntitlements");
  }

  window.dispatchEvent(new Event("auth-session-updated"));
}
>>>>>>> cfccd88 (fix: resolve 9 VedaSchool functional and UI issues)

export async function clearAuthSession() {
  const token = getAuthToken();
  if (token) {
    try {
      await fetch(`${config.API_BASE_URL}/auth/logout`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
      }).catch(() => {});
    } catch (e) {
      // Best-effort logout notification
    }
  }
<<<<<<< HEAD
  clearAuthStorage();
=======
  localStorage.removeItem("token");
  localStorage.removeItem("refreshToken");
  localStorage.removeItem("role");
  localStorage.removeItem("permissions");
  localStorage.removeItem("platformPermissions");
  localStorage.removeItem("schoolEntitlements");
  localStorage.removeItem("user");
  window.dispatchEvent(new Event("auth-session-updated"));
}

export function getAuthToken() {
  return localStorage.getItem("token");
}

export function getRefreshToken() {
  return localStorage.getItem("refreshToken");
}

export function isTokenExpired(token) {
  if (!token || typeof token !== "string") return true;
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return true;
    const base64Url = parts[1];
    const base64 = base64Url.replace(/-/g, "+").replace(/_/g, "/");
    const jsonPayload = decodeURIComponent(
      atob(base64)
        .split("")
        .map((c) => "%" + ("00" + c.charCodeAt(0).toString(16)).slice(-2))
        .join("")
    );
    const payload = JSON.parse(jsonPayload);
    if (!payload.exp) return false;
    return payload.exp * 1000 <= Date.now() + 5000;
  } catch (_) {
    return true;
  }
>>>>>>> cfccd88 (fix: resolve 9 VedaSchool functional and UI issues)
}

export function navigateAfterRoleLogin(role, navigate) {
  if (role === "superadmin") navigate("/superadmin-front/dashboard");
  else if (role === "admin") navigate("/admin-front");
  else if (role === "teacher") navigate("/staff-front");
  else if (role === "parent") navigate("/parent-front");
  else if (role === "staff") navigate("/staff-front");
  else if (role === "student") navigate("/student-front");
  else if (role === "hr") navigate("/hr");
  else if (role === "receptionist") navigate("/receptionist");
  else if (role === "admission") navigate("/admission");
  else if (role === "transport") navigate("/admin/transport");
  else navigate("/");
}

export function getRoleDashboardPath() {
  const role = getAuthRole();
  if (role === "superadmin") return "/superadmin-front/dashboard";
  if (role === "admin") return "/admin-front";
  if (role === "teacher") return "/teacher";
  if (role === "parent") return "/parent-front";
  if (role === "staff") return "/staff-front";
  if (role === "student") return "/student-front";
  if (role === "hr") return "/hr";
  if (role === "receptionist") return "/receptionist";
  if (role === "admission") return "/admission";
  if (role === "transport") return "/admin/transport";
  return "/";
}

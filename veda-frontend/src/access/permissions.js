/**
 * Centralized Permission Definitions & Normalization Utilities
 *
 * Reconciles PlatformAdmin.permissions (module-level { view, create, edit, delete })
 * with system RolePermission entries and role hierarchies.
 */

import { authStorage } from "../utils/authStorage";

// Mapping of module names/aliases to canonical keys
export const MODULE_KEY_MAP = {
  "admin sis": "sis",
  "student sis": "sis",
  "teacher sis": "sis",
  "child overview": "sis",
  "sis": "sis",
  "students": "students",
  "student": "students",
  "staff": "sis",
  "parents": "sis",
  "attendance": "sis",
  "classes": "sis",
  "timetable": "sis",
  "reports": "sis",
  "communication": "communication",
  "messages": "communication",
  "notices": "communication",
  "logs": "communication",
  "complaints": "communication",
  "compliance": "compliance",
  "admin calendar": "calendar",
  "calendar": "calendar",
  "admin fees": "fees",
  "fees": "fees",
  "cashier": "fees",
  "exams": "exams",
  "gradebook": "gradebook",
  "hr module": "hr",
  "hr": "hr",
  "receptionist": "receptionist",
  "admission": "admission",
  "transport module": "transport",
  "transport": "transport",
  "fleet manager": "transport",
  "fleet": "transport",
  "integrations": "integrations",
  "app marketplace": "integrations",
  "settings": "settings",
  "dashboard": "dashboard",
  "identity & access": "identity_access",
  "identity-access": "identity_access",
  "institution setup": "institution_setup",
  "setup-profile": "institution_setup",
};

/**
 * Normalizes any module name or key to its canonical identifier.
 */
export function normalizeModuleKey(name) {
  if (!name) return "";
  const key = String(name).trim().toLowerCase();
  return MODULE_KEY_MAP[key] || key.replace(/\s+/g, "_");
}

/**
 * Safely reads stored platform permissions from this tab's authentication.
 */
export function getStoredPlatformPermissions() {
  return authStorage.getStoredPlatformPermissions();
}

/**
 * Safely reads stored discrete permissions from this tab's authentication.
 */
export function getStoredPermissions() {
  return authStorage.getStoredPermissions();
}

export function getStoredSchoolEntitlements() {
  try {
    const raw = localStorage.getItem("schoolEntitlements");
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

const isModuleEntitledForSchool = (canonicalKey, schoolEntitlements) => {
  const ent = schoolEntitlements ?? getStoredSchoolEntitlements();
  if (!ent || typeof ent !== "object") return false;
  if (canonicalKey === "sis" || canonicalKey === "students") {
    return ent.sis === true || ent.students === true;
  }
  return ent[canonicalKey] === true;
};

/**
 * Checks if the user has permission to VIEW an entire module.
 *
 * Effective Access = School Module Entitlement AND Role-Level Permission.
 */
export function checkModuleViewAccess(
  { role, platformPermissions, permissions, schoolEntitlements },
  moduleName
) {
  const normRole = String(role || "").toLowerCase();
  const canonicalKey = normalizeModuleKey(moduleName);

  // Settings and Dashboard are universal for authorized sessions
  if (canonicalKey === "dashboard" || canonicalKey === "settings") {
    return true;
  }

  // SuperAdmin has view access to all institutional modules and platform modules
  if (normRole === "superadmin") {
    return true;
  }

  // School-level entitlement gate applies to EVERY school role (admin, teacher, student, parent, staff, etc.)
  if (!isModuleEntitledForSchool(canonicalKey, schoolEntitlements)) {
    return false;
  }

  // School Admin: MUST have explicit view permission in platformPermissions
  if (normRole === "admin") {
    const rows = platformPermissions || getStoredPlatformPermissions();
    if (!rows || !Array.isArray(rows) || rows.length === 0) {
      return false;
    }

    if (canonicalKey === "sis") {
      const sisRow = rows.find((p) => normalizeModuleKey(p.module) === "sis");
      const studentsRow = rows.find((p) => normalizeModuleKey(p.module) === "students");
      return sisRow?.view === true || studentsRow?.view === true;
    }

    const row = rows.find((p) => normalizeModuleKey(p.module) === canonicalKey);
    return row?.view === true;
  }

  // School roles permitted domains (still gated by schoolEntitlements above)
  if (normRole === "teacher") {
    return ["sis", "communication", "calendar", "exams", "gradebook"].includes(canonicalKey);
  }
  if (normRole === "student") {
    return ["sis", "communication", "calendar", "transport", "exams"].includes(canonicalKey);
  }
  if (normRole === "parent") {
    return ["sis", "communication", "calendar", "fees", "transport", "exams"].includes(canonicalKey);
  }
  if (normRole === "hr" && canonicalKey === "hr") return true;
  if (normRole === "receptionist" && (canonicalKey === "receptionist" || canonicalKey === "admission")) return true;
  if (normRole === "admission" && canonicalKey === "admission") return true;
  if ((normRole === "transport" || normRole === "fleet") && canonicalKey === "transport") return true;
  if (normRole === "staff" && ["fees", "sis", "communication", "calendar"].includes(canonicalKey)) return true;

  // Fallback check against discrete permission array e.g. "view_student", "view_fees"
  const discreteList = permissions || getStoredPermissions();
  if (Array.isArray(discreteList)) {
    if (discreteList.includes(`view_${canonicalKey}`)) return true;
  }

  return false;
}

/**
 * Checks if the user has permission to perform a specific action on a module or resource.
 *
 * Action: 'view' | 'create' | 'edit' | 'delete' | 'export' | 'import' | 'manage' | 'approve'
 */
export function checkActionAccess(
  { role, platformPermissions, permissions, schoolEntitlements },
  action,
  resource
) {
  const normRole = String(role || "").toLowerCase();
  const normAction = String(action || "").toLowerCase();
  const canonicalResource = normalizeModuleKey(resource);

  if (normRole === "superadmin") {
    return true;
  }

  if (!isModuleEntitledForSchool(canonicalResource, schoolEntitlements)) {
    return false;
  }

  // Admin role: Check platformPermissions row for create, edit, delete, view
  if (normRole === "admin") {
    const rows = platformPermissions || getStoredPlatformPermissions();
    if (rows && Array.isArray(rows) && rows.length > 0) {
      let row = rows.find((p) => normalizeModuleKey(p.module) === canonicalResource);
      if (!row && canonicalResource === "students") {
        row = rows.find((p) => normalizeModuleKey(p.module) === "sis");
      }
      if (normAction === "view" && (canonicalResource === "sis" || canonicalResource === "students")) {
        const sisRow = rows.find((p) => normalizeModuleKey(p.module) === "sis");
        const studentsRow = rows.find((p) => normalizeModuleKey(p.module) === "students");
        if (canonicalResource === "students") {
          return studentsRow ? studentsRow.view === true : sisRow?.view === true;
        }
        return sisRow?.view === true || studentsRow?.view === true;
      }
      if (row) {
        if (normAction === "view") return row.view === true;
        if (normAction === "create") return row.create === true;
        if (normAction === "edit") return row.edit === true;
        if (normAction === "delete") return row.delete === true;
        if (normAction === "import") return row.create === true;
        if (normAction === "export") return row.view === true;
        if (normAction === "manage") return row.create === true && row.edit === true;
        if (normAction === "approve") return row.edit === true;
      }
    }
    return false;
  }

  // Check discrete permission string e.g. 'delete_student', 'edit_staff', 'approve_leave'
  const discreteList = permissions || getStoredPermissions();
  if (Array.isArray(discreteList)) {
    const directKey = `${normAction}_${canonicalResource}`;
    if (discreteList.includes(directKey)) return true;
  }

  return false;
}


import { getStoredPlatformPermissions as readStoredPlatformPermissions } from "../utils/authStorage";

const MODULE_PERMISSION_KEYS = {
  "Admin SIS": ["sis", "students"],
  Communication: ["communication"],
  "Admin Calendar": ["calendar"],
  "Admin Fees": ["fees"],
  "HR Module": ["hr"],
  Receptionist: ["receptionist"],
  Admission: ["admission"],
  "Transport Module": ["transport"],
  Fees: ["fees"],
};

export const getStoredPlatformPermissions = () => {
  const stored = readStoredPlatformPermissions();
  return Array.isArray(stored) ? stored : [];
};

const getStoredSchoolEntitlements = () => {
  try {
    const raw = localStorage.getItem("schoolEntitlements");
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

export const canViewModule = (moduleName, platformPermissions) => {
  const role = String(localStorage.getItem("role") || "").toLowerCase();
  if (role === "superadmin") return true;

  const keys = MODULE_PERMISSION_KEYS[moduleName];
  if (!keys?.length) return true;

  const ent = getStoredSchoolEntitlements();
  if (!ent || typeof ent !== "object") return false;
  const entitled = keys.some((k) => ent[k] === true);
  if (!entitled) return false;

  const rows = platformPermissions || getStoredPlatformPermissions();
  if (!rows.length) return false;

  return keys.some((key) => {
    const row = rows.find(
      (p) => String(p.module || "").toLowerCase() === key
    );
    return row?.view === true;
  });
};

export const filterModulesByPermission = (modules, platformPermissions) => {
  const role = String(localStorage.getItem("role") || "").toLowerCase();
  if (role === "superadmin") return modules;

  const rows = platformPermissions || getStoredPlatformPermissions();
  if (!rows.length) return [];
  return modules.filter((mod) => canViewModule(mod.name, rows));
};

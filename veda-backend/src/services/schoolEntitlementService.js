const mongoose = require("mongoose");
const School = require("../models/School");
const Role = require("../models/Role");
const User = require("../models/User");
const PlatformAdmin = require("../models/PlatformAdmin");
const SetupWizard = require("../modules/setupWizard/setupWizardModel");
const Institution = require("../modules/institution/institutionModel");

const CANONICAL_MODULES = [
  "sis",
  "students",
  "communication",
  "calendar",
  "fees",
  "exams",
  "gradebook",
  "hr",
  "transport",
  "admission",
  "receptionist",
  "compliance",
];

// Modules configurable during onboarding Step 5 (enabledModules)
const SETUP_WIZARD_GATED_MODULES = new Set([
  "sis",
  "exams",
  "fees",
  "communication",
  "transport",
  "hr",
]);

const INSTITUTION_CHECKABLE_MODULES = [
  "sis",
  "transport",
  "exams",
  "hr",
  "communication",
];

const MODULE_ALIASES = {
  "admin sis": "sis",
  "student sis": "sis",
  "teacher sis": "sis",
  "child overview": "sis",
  sis: "sis",
  academics: "sis",
  attendance: "sis",
  timetable: "sis",
  reports: "sis",
  students: "students",
  student: "students",
  communication: "communication",
  messages: "communication",
  notices: "communication",
  logs: "communication",
  complaints: "communication",
  "admin calendar": "calendar",
  calendar: "calendar",
  "admin fees": "fees",
  fees: "fees",
  cashier: "fees",
  exams: "exams",
  gradebook: "gradebook",
  "hr module": "hr",
  hr: "hr",
  payroll: "hr",
  "transport module": "transport",
  transport: "transport",
  "fleet manager": "transport",
  fleet: "transport",
  admission: "admission",
  receptionist: "receptionist",
  compliance: "compliance",
};

// Role-level baseline module visibility (effective access requires BOTH school entitlement AND role permission).
const ROLE_MODULE_ACCESS = {
  superadmin: new Set(CANONICAL_MODULES),
  teacher: new Set(["sis", "communication", "calendar", "exams", "gradebook"]),
  student: new Set(["sis", "communication", "calendar", "transport", "exams"]),
  parent: new Set(["sis", "communication", "calendar", "fees", "transport", "exams"]),
  staff: new Set(["sis", "fees", "communication", "calendar", "transport"]),
  hr: new Set(["hr"]),
  receptionist: new Set(["receptionist", "admission"]),
  admission: new Set(["admission"]),
  transport: new Set(["transport"]),
  fleet: new Set(["transport"]),
};

const normalizeModuleKey = (value) => {
  if (!value) return "";
  const cleaned = String(value).trim().toLowerCase();
  return MODULE_ALIASES[cleaned] || cleaned.replace(/\s+/g, "_");
};

const buildUniformEntitlements = (value) => {
  const map = {};
  for (const key of CANONICAL_MODULES) {
    map[key] = Boolean(value);
  }
  return map;
};

const findPermissionRow = (platformPermissions = [], moduleKey) => {
  if (!Array.isArray(platformPermissions)) return null;
  const canonical = normalizeModuleKey(moduleKey);
  return (
    platformPermissions.find((row) => normalizeModuleKey(row?.module) === canonical) ||
    null
  );
};

const checkPlatformAdminCrud = (platformPermissions, moduleKey, action = "view") => {
  const rows = Array.isArray(platformPermissions) ? platformPermissions : [];
  if (rows.length === 0) return false;

  const canonical = normalizeModuleKey(moduleKey);
  const normAction = String(action || "view").toLowerCase();

  // Reading general SIS endpoints or Students endpoints is allowed if either SIS or Students has view=true
  if (normAction === "view" && (canonical === "sis" || canonical === "students")) {
    const sisRow = findPermissionRow(rows, "sis");
    const studentsRow = findPermissionRow(rows, "students");
    if (canonical === "students") {
      return studentsRow ? studentsRow.view === true : Boolean(sisRow?.view);
    }
    return Boolean(sisRow?.view || studentsRow?.view);
  }

  const row = findPermissionRow(rows, canonical);
  if (row) {
    return row[normAction] === true;
  }

  // Fallback for "students" write operations only if no explicit Students row exists
  if (canonical === "students") {
    const sisRow = findPermissionRow(rows, "sis");
    if (sisRow) return sisRow[normAction] === true;
  }

  return false;
};

const applyAdminEntitlements = (entitlements, admins) => {
  const activeAdmins = admins.filter((a) => a.status === "active");
  const adminsToEvaluate = activeAdmins.length > 0 ? activeAdmins : admins;

  for (const key of CANONICAL_MODULES) {
    if (
      key === "receptionist" &&
      !adminsToEvaluate.some((adm) => findPermissionRow(adm.permissions, "receptionist"))
    ) {
      // Legacy admins created before Receptionist was a separate permission fall back to Admission entitlement.
      entitlements[key] = entitlements[key] && Boolean(entitlements.admission);
      continue;
    }
    const grantedToSchool = adminsToEvaluate.some((adm) =>
      checkPlatformAdminCrud(adm.permissions, key, "view")
    );
    entitlements[key] = entitlements[key] && grantedToSchool;
  }
};

/**
 * Computes effective school-level module entitlements.
 *
 * Sources combined cleanly:
 * 1. SetupWizard disabledModules / enabledModules (when onboarding completed)
 * 2. Institution.modules explicit false flags
 * 3. School Admin PlatformAdmin.permissions (when non-owner admin(s) exist for the school)
 *
 * Calendar is standalone and is NOT auto-enabled by SIS.
 */
async function getSchoolModuleEntitlements(schoolId) {
  if (!schoolId || !mongoose.isValidObjectId(String(schoolId))) {
    return buildUniformEntitlements(false);
  }

  const entitlements = buildUniformEntitlements(true);

  const [school, setupWizard, institution, adminRole, superRole] = await Promise.all([
    School.findById(schoolId).select("ownerUserId").lean(),
    SetupWizard.findOne({ schoolId })
      .select("setupStatus enabledModules disabledModules")
      .lean(),
    Institution.findOne({ schoolId }).select("modules").lean(),
    Role.findOne({ name: "admin" }).select("_id").lean(),
    Role.findOne({ name: "superadmin" }).select("_id").lean(),
  ]);

  if (setupWizard) {
    const disabledSet = new Set(
      (setupWizard.disabledModules || []).map(normalizeModuleKey).filter(Boolean)
    );
    for (const key of CANONICAL_MODULES) {
      if (disabledSet.has(key)) {
        entitlements[key] = false;
      }
    }

    if (
      setupWizard.setupStatus === "completed" &&
      Array.isArray(setupWizard.enabledModules) &&
      setupWizard.enabledModules.length > 0
    ) {
      const enabledSet = new Set(
        setupWizard.enabledModules.map(normalizeModuleKey).filter(Boolean)
      );
      for (const key of SETUP_WIZARD_GATED_MODULES) {
        if (!enabledSet.has(key)) {
          entitlements[key] = false;
        }
      }
    }
  }

  if (institution?.modules && typeof institution.modules === "object") {
    for (const key of INSTITUTION_CHECKABLE_MODULES) {
      if (institution.modules[key] === false) {
        entitlements[key] = false;
      }
    }
  }

  const [schoolAdminRecords, superUsers] = await Promise.all([
    PlatformAdmin.find({ schoolId, isDraft: false })
      .select("userId email status permissions")
      .lean(),
    superRole
      ? User.find({ schoolId, roleId: superRole._id }).select("_id email").lean()
      : Promise.resolve([]),
  ]);

  const excludedUserIds = new Set(
    [school?.ownerUserId, ...superUsers.map((u) => u._id)]
      .filter(Boolean)
      .map((id) => String(id))
  );
  const excludedEmails = new Set(
    superUsers.map((u) => String(u.email || "").trim().toLowerCase()).filter(Boolean)
  );

  // Exclude SuperAdmin owner profiles so only delegated School Admin grants govern school module entitlements.
  const delegatedSchoolAdmins = (schoolAdminRecords || []).filter((adm) => {
    if (adm.userId && excludedUserIds.has(String(adm.userId))) return false;
    if (adm.email && excludedEmails.has(String(adm.email).trim().toLowerCase())) return false;
    return true;
  });

  if (delegatedSchoolAdmins.length > 0) {
    applyAdminEntitlements(entitlements, delegatedSchoolAdmins);
  } else if (adminRole) {
    // Fallback check if admin Users exist without matching schoolId on PlatformAdmin yet
    const adminUsers = await User.find({ schoolId, roleId: adminRole._id })
      .select("_id email")
      .lean();
    if (adminUsers.length > 0) {
      const adminEmails = adminUsers
        .map((u) => String(u.email || "").trim().toLowerCase())
        .filter(Boolean);
      const matchedAdmins = await PlatformAdmin.find({
        email: { $in: adminEmails },
        isDraft: false,
      })
        .select("status permissions")
        .lean();
      if (matchedAdmins.length > 0) {
        applyAdminEntitlements(entitlements, matchedAdmins);
      }
    }
  }

  return entitlements;
}

/**
 * Computes role-level + school-level effective module access.
 * Effective Access = School Module Entitlement AND Role-Level Permission.
 */
async function evaluateEffectiveModuleAccess(userContext, moduleKey) {
  const normRole = String(userContext?.role || "").toLowerCase().trim();
  const canonical = normalizeModuleKey(moduleKey);

  if (normRole === "superadmin") {
    return { allowed: true, reason: "superadmin" };
  }

  if (!userContext?.schoolId) {
    return {
      allowed: false,
      reason: "NO_SCHOOL_CONTEXT",
      message: "Your account is not linked to a school.",
    };
  }

  const entitlements =
    userContext.schoolEntitlements ||
    (await getSchoolModuleEntitlements(userContext.schoolId));

  if (entitlements?.[canonical] !== true) {
    return {
      allowed: false,
      reason: "SCHOOL_ENTITLEMENT_DENIED",
      message: `Access denied: ${canonical.toUpperCase()} module is not enabled for your school.`,
    };
  }

  if (normRole === "admin") {
    const allowedByAdmin = checkPlatformAdminCrud(
      userContext.platformPermissions,
      canonical,
      "view"
    );
    if (!allowedByAdmin) {
      return {
        allowed: false,
        reason: "ADMIN_PERMISSION_DENIED",
        message: `Access denied: Your admin role does not have view access to ${canonical}.`,
      };
    }
    return { allowed: true, entitlements };
  }

  const allowedSet = ROLE_MODULE_ACCESS[normRole];
  if (allowedSet && allowedSet.has(canonical)) {
    return { allowed: true, entitlements };
  }

  return {
    allowed: false,
    reason: "ROLE_PERMISSION_DENIED",
    message: `Access denied: Your role does not permit access to ${canonical}.`,
  };
}

module.exports = {
  CANONICAL_MODULES,
  ROLE_MODULE_ACCESS,
  normalizeModuleKey,
  findPermissionRow,
  checkPlatformAdminCrud,
  getSchoolModuleEntitlements,
  evaluateEffectiveModuleAccess,
};

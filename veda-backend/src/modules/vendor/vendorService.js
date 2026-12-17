const mongoose = require("mongoose");

const School = require("../../models/School");
const User = require("../../models/User");
const Role = require("../../models/Role");
const Workspace = require("../workspace/models/workspaceModel");
const OnboardingProgress = require("../onboarding/models/onboardingProgressModel");
const SuperadminLanding = require("../superadminLanding/superadminLandingModel");
const Institution = require("../institution/institutionModel");
const Student = require("../student/studentModels");
const Staff = require("../staff/staffModels");
const Parent = require("../parents/parentModel");

const {
  ONBOARDING_COMPLETED,
  ONBOARDING_IN_PROGRESS,
  ONBOARDING_NOT_STARTED,
  ONBOARDING_UNAVAILABLE,
} = require("./vendorConstants");

const asObjectId = (id) => new mongoose.Types.ObjectId(String(id));

const safeDate = (v) => (v ? new Date(v).toISOString() : null);
const dateOnly = (v) => (v ? new Date(v).toISOString().slice(0, 10) : null);

const normalizeSchoolStatus = (status) => {
  const s = String(status || "").toLowerCase();
  if (s === "active") return "Active";
  if (s === "inactive") return "Inactive";
  if (s === "created") return "Created";
  return "Unknown";
};

const getLocation = (landing) => {
  const p = landing?.profile || {};
  const parts = [p.city, p.state, p.country].map((x) => String(x || "").trim()).filter(Boolean);
  return parts.length ? parts.join(", ") : "Unavailable";
};

const getOnboardingStatus = ({ onboarding, workspace }) => {
  if (!onboarding && !workspace) return ONBOARDING_UNAVAILABLE;
  const completed = Boolean(onboarding?.onboardingCompleted || onboarding?.isCompleted);
  if (completed) return ONBOARDING_COMPLETED;

  const hasProgress = Boolean(
    (onboarding?.completedSteps && onboarding.completedSteps.length > 0) ||
    (onboarding?.currentStep && onboarding.currentStep > 1) ||
    workspace?.workspaceStatus === "created" ||
    workspace?.schoolId
  );
  if (hasProgress) return ONBOARDING_IN_PROGRESS;
  return ONBOARDING_NOT_STARTED;
};

const getSetupProgressLabel = ({ onboardingStatus }) => {
  if (onboardingStatus === ONBOARDING_COMPLETED) return "Completed";
  if (onboardingStatus === ONBOARDING_IN_PROGRESS) return "In progress";
  if (onboardingStatus === ONBOARDING_NOT_STARTED) return "Not started";
  return "Unavailable";
};

async function getRoleMap() {
  const roles = await Role.find({}, { name: 1 }).lean();
  const map = new Map();
  for (const r of roles) map.set(String(r._id), String(r.name || "").toLowerCase());
  return map;
}

async function getSchoolsBase() {
  return School.find({}, { name: 1, status: 1, createdAt: 1, ownerUserId: 1, workspaceId: 1 })
    .sort({ createdAt: -1 })
    .lean();
}

async function getWorkspaceMapByIds(workspaceIds) {
  if (!workspaceIds.length) return new Map();
  const rows = await Workspace.find(
    { _id: { $in: workspaceIds } },
    { _id: 1, schoolId: 1, userId: 1, workspaceStatus: 1, workspaceAccess: 1, schoolName: 1 }
  ).lean();
  return new Map(rows.map((r) => [String(r._id), r]));
}

async function getOnboardingMapByOwnerIds(ownerIds) {
  if (!ownerIds.length) return new Map();
  const rows = await OnboardingProgress.find(
    { userId: { $in: ownerIds } },
    { userId: 1, onboardingCompleted: 1, isCompleted: 1, completedSteps: 1, currentStep: 1, completedAt: 1, onboardingCompletedAt: 1 }
  ).lean();
  return new Map(rows.map((r) => [String(r.userId), r]));
}

async function getLandingMap(schoolIds) {
  if (!schoolIds.length) return new Map();
  const rows = await SuperadminLanding.find(
    { schoolId: { $in: schoolIds } },
    { schoolId: 1, "profile.city": 1, "profile.state": 1, "profile.country": 1, "profile.schoolName": 1 }
  ).lean();
  return new Map(rows.map((r) => [String(r.schoolId), r]));
}

async function getInstitutionMap(schoolIds) {
  if (!schoolIds.length) return new Map();
  const rows = await Institution.find(
    { schoolId: { $in: schoolIds } },
    { schoolId: 1, modules: 1, status: 1, "identity.schoolName": 1, "contact.city": 1, "contact.state": 1 }
  ).lean();
  return new Map(rows.map((r) => [String(r.schoolId), r]));
}

async function getUserAggregatesBySchool({ from, to } = {}) {
  const match = { schoolId: { $exists: true, $ne: null } };
  const pipeline = [
    { $match: match },
    {
      $group: {
        _id: "$schoolId",
        totalAccounts: { $sum: 1 },
        activeAccounts: { $sum: { $cond: [{ $eq: ["$status", "active"] }, 1, 0] } },
        lastLogin: { $max: "$lastLogin" },
        activeUsersInRange: {
          $sum: {
            $cond: [
              {
                $and: [
                  { $ne: ["$lastLogin", null] },
                  ...(from ? [{ $gte: ["$lastLogin", from] }] : []),
                  ...(to ? [{ $lte: ["$lastLogin", to] }] : []),
                ],
              },
              1,
              0,
            ],
          },
        },
      },
    },
  ];
  const rows = await User.aggregate(pipeline);
  return new Map(rows.map((r) => [String(r._id), r]));
}

async function getRoleCountsBySchool(schoolId) {
  const sid = asObjectId(schoolId);
  const rows = await User.aggregate([
    { $match: { schoolId: sid } },
    { $group: { _id: "$roleId", count: { $sum: 1 } } },
  ]);
  const roleMap = await getRoleMap();
  const byRole = {};
  for (const row of rows) {
    const name = roleMap.get(String(row._id)) || "unknown";
    byRole[name] = (byRole[name] || 0) + row.count;
  }
  return byRole;
}

async function getDomainCountsBySchool(schoolId) {
  const sid = asObjectId(schoolId);
  const [students, parents, teachers, otherStaff, admins, superadmins] = await Promise.all([
    Student.countDocuments({ schoolId: sid }),
    Parent.countDocuments({ schoolId: sid }),
    Staff.countDocuments({ schoolId: sid, "personalInfo.role": "Teacher" }),
    Staff.countDocuments({ schoolId: sid, "personalInfo.role": { $ne: "Teacher" } }),
    User.countDocuments({ schoolId: sid, /* role resolved below */ }),
    Promise.resolve(0),
  ]);

  const roleMap = await getRoleMap();
  const roleIds = [...roleMap.entries()];
  const adminRoleId = roleIds.find(([, n]) => n === "admin")?.[0];
  const superadminRoleId = roleIds.find(([, n]) => n === "superadmin")?.[0];
  const [adminCount, superadminCount] = await Promise.all([
    adminRoleId ? User.countDocuments({ schoolId: sid, roleId: adminRoleId }) : 0,
    superadminRoleId ? User.countDocuments({ schoolId: sid, roleId: superadminRoleId }) : 0,
  ]);

  return {
    students,
    teachers,
    parents,
    schoolSuperAdmins: superadminCount,
    schoolAdmins: adminCount,
    otherStaff,
    totalUserAccounts: await User.countDocuments({ schoolId: sid }),
  };
}

function buildSchoolRow({ school, workspace, onboarding, landing, userAgg }) {
  const onboardingStatus = getOnboardingStatus({ onboarding, workspace });
  const lastLogin = userAgg?.lastLogin || null;
  return {
    id: String(school._id),
    name: school.name,
    location: getLocation(landing),
    registeredOn: dateOnly(school.createdAt),
    status: normalizeSchoolStatus(school.status),
    onboardingStatus,
    setupProgress: getSetupProgressLabel({ onboardingStatus }),
    usersCount: Number(userAgg?.totalAccounts || 0),
    lastActivity: dateOnly(lastLogin),
    lastActivityStatus: "proxy_last_login",
  };
}

function matchesSchoolFilters(row, { q, status, onboardingStatus }) {
  if (q) {
    const needle = q.toLowerCase();
    const hay = `${row.name} ${row.id}`.toLowerCase();
    if (!hay.includes(needle)) return false;
  }
  if (status && row.status.toLowerCase() !== status.toLowerCase()) return false;
  if (onboardingStatus) {
    if (onboardingStatus.toLowerCase() === "incomplete") {
      if (row.onboardingStatus === ONBOARDING_COMPLETED) return false;
    } else if (row.onboardingStatus.toLowerCase() !== onboardingStatus.toLowerCase()) {
      return false;
    }
  }
  return true;
}

function sortRows(rows, sortBy, sortDir) {
  const dir = sortDir;
  const val = (r) => {
    switch (sortBy) {
      case "name": return (r.name || "").toLowerCase();
      case "lastActivity": return r.lastActivity || "";
      case "usersCount": return Number(r.usersCount || 0);
      case "registeredOn":
      default: return r.registeredOn || "";
    }
  };
  return rows.sort((a, b) => {
    const av = val(a);
    const bv = val(b);
    if (av < bv) return -1 * dir;
    if (av > bv) return 1 * dir;
    return String(a.id).localeCompare(String(b.id));
  });
}

async function getSchoolContextMaps() {
  const schools = await getSchoolsBase();
  const workspaceIds = schools.map((s) => s.workspaceId).filter(Boolean);
  const ownerIds = schools.map((s) => s.ownerUserId).filter(Boolean);
  const schoolIds = schools.map((s) => s._id);

  const [workspaceMap, onboardingMap, landingMap, userAggMap] = await Promise.all([
    getWorkspaceMapByIds(workspaceIds),
    getOnboardingMapByOwnerIds(ownerIds),
    getLandingMap(schoolIds),
    getUserAggregatesBySchool(),
  ]);

  return { schools, workspaceMap, onboardingMap, landingMap, userAggMap };
}

async function listSchools({ q, status, onboardingStatus, sortBy = "registeredOn", sortDir = -1, page, limit, skip }) {
  const { schools, workspaceMap, onboardingMap, landingMap, userAggMap } = await getSchoolContextMaps();

  const rows = schools.map((school) => {
    const workspace = school.workspaceId ? workspaceMap.get(String(school.workspaceId)) : null;
    const onboarding = school.ownerUserId ? onboardingMap.get(String(school.ownerUserId)) : null;
    const verifiedOnboarding = onboarding && workspace && String(workspace.userId) === String(school.ownerUserId)
      ? onboarding
      : onboarding && !workspace
      ? onboarding
      : onboarding && String(onboarding.userId) === String(school.ownerUserId)
      ? onboarding
      : null;
    const landing = landingMap.get(String(school._id));
    const userAgg = userAggMap.get(String(school._id));
    return buildSchoolRow({ school, workspace, onboarding: verifiedOnboarding, landing, userAgg });
  }).filter((row) => matchesSchoolFilters(row, { q, status, onboardingStatus }));

  sortRows(rows, sortBy, sortDir);
  const total = rows.length;
  const items = rows.slice(skip, skip + limit);
  return { items, total, page, limit };
}

async function getSchoolDetail(schoolId) {
  const school = await School.findById(schoolId, { name: 1, status: 1, createdAt: 1, ownerUserId: 1, workspaceId: 1 }).lean();
  if (!school) return null;

  const [workspace, onboarding, landing, institution, userAgg, domainCounts] = await Promise.all([
    school.workspaceId ? Workspace.findById(school.workspaceId, { userId: 1, workspaceStatus: 1, workspaceAccess: 1, schoolName: 1, workspaceSlug: 1, workspaceUrl: 1, workspacePreviewUrl: 1, subscriptionStatus: 1, paymentStatus: 1 }).lean() : null,
    school.ownerUserId ? OnboardingProgress.findOne({ userId: school.ownerUserId }, { userId: 1, onboardingCompleted: 1, isCompleted: 1, completedSteps: 1, currentStep: 1, completedAt: 1, onboardingCompletedAt: 1 }).lean() : null,
    SuperadminLanding.findOne({ schoolId: school._id }, { "profile.city": 1, "profile.state": 1, "profile.country": 1, "profile.schoolName": 1, "profile.schoolType": 1, "profile.board": 1 }).lean(),
    Institution.findOne({ schoolId: school._id }, { modules: 1, status: 1, identity: 1, contact: 1 }).lean(),
    User.aggregate([
      { $match: { schoolId: school._id } },
      { $group: { _id: "$schoolId", totalAccounts: { $sum: 1 }, lastLogin: { $max: "$lastLogin" }, activeUsers30d: { $sum: { $cond: [{ $and: [{ $ne: ["$lastLogin", null] }, { $gte: ["$lastLogin", new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)] }] }, 1, 0] } } } },
    ]).then((r) => r[0] || null),
    getDomainCountsBySchool(school._id),
  ]);

  const verifiedOnboarding = onboarding && (!school.ownerUserId || String(onboarding.userId) === String(school.ownerUserId))
    ? onboarding
    : null;
  if (workspace && school.ownerUserId && String(workspace.userId) !== String(school.ownerUserId)) {
  }

  const onboardingStatus = getOnboardingStatus({ onboarding: verifiedOnboarding, workspace });
  const row = buildSchoolRow({ school, workspace, onboarding: verifiedOnboarding, landing, userAgg: userAgg || {} });

  const modules = institution?.modules && typeof institution.modules === "object"
    ? Object.entries(institution.modules).map(([name, enabled]) => ({ name: name.toUpperCase() === "SIS" ? "SIS" : name.charAt(0).toUpperCase() + name.slice(1), enabled: Boolean(enabled) }))
    : [];

  const workspaces = workspace
    ? [{
        id: String(workspace._id),
        school: school.name || workspace.schoolName || "—",
        status: workspace.workspaceAccess && workspace.workspaceStatus === "created"
          ? "Active"
          : workspace.workspaceStatus === "created"
            ? "Created"
            : workspace.workspaceStatus === "draft"
              ? "Draft"
              : (workspace.workspaceStatus || "Unknown"),
        workspaceStatus: workspace.workspaceStatus || "Unknown",
        workspaceAccess: Boolean(workspace.workspaceAccess),
        workspaceSlug: workspace.workspaceSlug || "",
        workspaceUrl: workspace.workspaceUrl || workspace.workspacePreviewUrl || "",
        subscriptionStatus: workspace.subscriptionStatus || "Unknown",
        paymentStatus: workspace.paymentStatus || "Unknown",
      }]
    : [];

  return {
    school: {
      id: row.id,
      name: row.name,
      location: row.location,
      registeredOn: row.registeredOn,
      status: row.status,
      schoolType: landing?.profile?.schoolType || "Unavailable",
      board: landing?.profile?.board || "Unavailable",
      usersCount: row.usersCount,
      setupProgress: row.setupProgress,
      onboardingStatus: row.onboardingStatus,
      lastActivity: row.lastActivity,
    },
    detail: {
      workspaces,
      administrators: [],
      administratorsStatus: "unavailable_public",
      administratorsNote: "Administrator details are hidden in the public portal.",
      accountCounts: [
        { role: "Students", count: domainCounts.students },
        { role: "Teachers", count: domainCounts.teachers },
        { role: "Parents", count: domainCounts.parents },
        { role: "School Super Admin", count: domainCounts.schoolSuperAdmins },
        { role: "School Admin", count: domainCounts.schoolAdmins },
        { role: "Other Staff", count: domainCounts.otherStaff },
      ],
      onboardingSteps: buildOnboardingSteps({ onboarding: verifiedOnboarding, onboardingStatus }),
      modules,
      modulesStatus: modules.length ? "partial" : "unavailable",
      activity: {
        lastActivity: row.lastActivity,
        lastActivityStatus: "proxy_last_login",
        activeUsers30d: Number(userAgg?.activeUsers30d || 0),
        activeUsers30dStatus: "proxy_last_login",
        successfulLogins30d: null,
        successfulLogins30dStatus: "unavailable",
      },
    },
  };
}

function buildOnboardingSteps({ onboarding, onboardingStatus }) {
  const steps = [
    "School profile",
    "Workspace creation",
    "Admin account setup",
    "Onboarding completion",
  ];
  if (!onboarding) {
    return steps.map((step, i) => ({ step, status: i === 0 ? "Unavailable" : "Unavailable" }));
  }
  const completed = Boolean(onboarding.onboardingCompleted || onboarding.isCompleted);
  const completedSteps = new Set((onboarding.completedSteps || []).map(Number));
  return [
    { step: "School profile", status: completedSteps.has(1) || completed || (onboarding.currentStep || 0) >= 1 ? "Completed" : "Pending" },
    { step: "Workspace creation", status: completedSteps.has(5) || completed ? "Completed" : (onboarding.currentStep || 0) >= 5 ? "In progress" : "Pending" },
    { step: "Admin account setup", status: completedSteps.has(6) || completed ? "Completed" : "Pending" },
    { step: "Onboarding completion", status: completed ? "Completed" : "Pending" },
  ];
}

function bucketStart(date, grain) {
  const d = new Date(date);
  if (grain === "month") return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
  if (grain === "day") return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = d.getUTCDay();
  const diff = (day === 0 ? -6 : 1) - day;
  const monday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + diff));
  return monday;
}

function bucketLabel(date, grain) {
  const d = new Date(date);
  if (grain === "month") return d.toLocaleString("en-US", { month: "short", year: "2-digit", timeZone: "UTC" });
  return d.toISOString().slice(0, 10);
}

function enumerateBuckets(from, to, grain) {
  const out = [];
  const cursor = new Date(bucketStart(from, grain));
  const end = new Date(bucketStart(to, grain));
  while (cursor <= end) {
    out.push(new Date(cursor));
    if (grain === "month") cursor.setUTCMonth(cursor.getUTCMonth() + 1);
    else if (grain === "day") cursor.setUTCDate(cursor.getUTCDate() + 1);
    else cursor.setUTCDate(cursor.getUTCDate() + 7);
    if (out.length > 120) break;
  }
  return out;
}

async function getOverview({ from, to, grain = "week", schoolId = null }) {
  const { schools, workspaceMap, onboardingMap, landingMap } = await getSchoolContextMaps();
  const schoolIds = schoolId ? [schoolId] : schools.map((s) => s._id);

  const rows = schools
    .filter((s) => !schoolId || String(s._id) === String(schoolId))
    .map((school) => {
      const workspace = school.workspaceId ? workspaceMap.get(String(school.workspaceId)) : null;
      const onboarding = school.ownerUserId ? onboardingMap.get(String(school.ownerUserId)) : null;
      const verifiedOnboarding = onboarding && String(onboarding.userId) === String(school.ownerUserId) ? onboarding : null;
      const landing = landingMap.get(String(school._id));
      return { school, workspace, onboarding: verifiedOnboarding, landing };
    });

  const totalSchools = rows.length;
  const activeSchools = rows.filter((r) => String(r.school.status).toLowerCase() === "active").length;
  const inactiveSchools = rows.filter((r) => String(r.school.status).toLowerCase() === "inactive").length;
  const createdSchools = rows.filter((r) => String(r.school.status).toLowerCase() === "created").length;
  const newSchoolsInRange = rows.filter((r) => r.school.createdAt && r.school.createdAt >= from && r.school.createdAt <= to).length;

  const statuses = rows.map((r) => getOnboardingStatus({ onboarding: r.onboarding, workspace: r.workspace }));
  const onboardingCompleted = statuses.filter((s) => s === ONBOARDING_COMPLETED).length;
  const onboardingInProgress = statuses.filter((s) => s === ONBOARDING_IN_PROGRESS).length;
  const onboardingNotStarted = statuses.filter((s) => s === ONBOARDING_NOT_STARTED).length;
  const onboardingKnownTotal = Math.max(0, totalSchools);
  const onboardingCompletionPct = onboardingKnownTotal ? Number(((onboardingCompleted / onboardingKnownTotal) * 100).toFixed(1)) : 0;

  const userMatch = { schoolId: { $in: schoolIds }, lastLogin: { $gte: from, $lte: to } };
  const activeUsersInRange = await User.countDocuments(userMatch);

  const buckets = enumerateBuckets(from, to, grain);
  const regMap = new Map();
  for (const b of buckets) regMap.set(bucketLabel(b, grain), 0);
  for (const r of rows) {
    if (!r.school.createdAt) continue;
    if (r.school.createdAt < from || r.school.createdAt > to) continue;
    const key = bucketLabel(bucketStart(r.school.createdAt, grain), grain);
    if (regMap.has(key)) regMap.set(key, regMap.get(key) + 1);
  }
  const registrationTrend = [...regMap.entries()].map(([label, schoolsCount]) => ({ label, schools: schoolsCount }));

  const engMap = new Map();
  for (const b of buckets) engMap.set(bucketLabel(b, grain), 0);
  const lastLoginUsers = await User.find(
    { schoolId: { $in: schoolIds }, lastLogin: { $gte: from, $lte: to } },
    { lastLogin: 1 }
  ).lean();
  for (const u of lastLoginUsers) {
    const key = bucketLabel(bucketStart(u.lastLogin, grain), grain);
    if (engMap.has(key)) engMap.set(key, engMap.get(key) + 1);
  }
  const engagementTrend = [...engMap.entries()].map(([label, activeUsers]) => ({ label, activeUsers }));

  const recentSchools = rows
    .slice()
    .sort((a, b) => new Date(b.school.createdAt) - new Date(a.school.createdAt))
    .slice(0, 5)
    .map(({ school, workspace, onboarding }) => {
      const onboardingStatus = getOnboardingStatus({ onboarding, workspace });
      return {
        id: String(school._id),
        name: school.name,
        registeredOn: dateOnly(school.createdAt),
        setupProgress: getSetupProgressLabel({ onboardingStatus }),
        status: normalizeSchoolStatus(school.status),
      };
    });

  return {
    meta: {
      asOf: new Date().toISOString().slice(0, 10),
      from: from.toISOString().slice(0, 10),
      to: to.toISOString().slice(0, 10),
      timezone: "UTC",
      isDemo: false,
    },
    kpis: {
      totalSchools: { value: totalSchools, context: `${newSchoolsInRange} new in selected period` },
      activeSchools: { value: activeSchools, context: "Current operational status" },
      inactiveSchools: { value: inactiveSchools, context: "Current operational status" },
      createdSchools: { value: createdSchools, context: "Setup not activated yet" },
      newSchools: { value: newSchoolsInRange, context: "Within selected date range" },
      onboardingCompletion: {
        value: `${onboardingCompletionPct}%`,
        rawValue: onboardingCompletionPct,
        context: `${onboardingCompleted} of ${onboardingKnownTotal} schools`,
        status: "partial",
      },
      activeUsers: {
        value: activeUsersInRange,
        context: "Active Users (based on last login)",
        status: "proxy_last_login",
      },
    },
    registrationTrend,
    engagementTrend,
    onboardingStatus: [
      { name: "Completed", value: onboardingCompleted, color: "#15803d" },
      { name: "In progress", value: onboardingInProgress, color: "#b45309" },
      { name: "Not started", value: onboardingNotStarted, color: "#a1a1aa" },
    ],
    roleEngagement: [],
    roleEngagementStatus: "unavailable",
    needsAttention: [
      { label: "Schools with incomplete onboarding", count: onboardingInProgress + onboardingNotStarted, tone: "warn" },
      { label: "Schools without recent login activity", count: await countSchoolsWithoutRecentLogin(schoolIds, from, to), tone: "muted", status: "proxy_last_login" },
    ],
    recentSchools,
  };
}

async function countSchoolsWithoutRecentLogin(schoolIds, from, to) {
  if (!schoolIds.length) return 0;
  const activeSchoolIds = await User.distinct("schoolId", { schoolId: { $in: schoolIds }, lastLogin: { $gte: from, $lte: to } });
  const activeSet = new Set(activeSchoolIds.map(String));
  return schoolIds.filter((id) => !activeSet.has(String(id))).length;
}

async function getRoleEngagement({ schoolIds, from, to }) {
  const roleMap = await getRoleMap();
  const totals = await User.aggregate([
    { $match: { schoolId: { $in: schoolIds } } },
    { $group: { _id: "$roleId", total: { $sum: 1 } } },
  ]);
  const active = await User.aggregate([
    { $match: { schoolId: { $in: schoolIds }, lastLogin: { $gte: from, $lte: to } } },
    { $group: { _id: "$roleId", active: { $sum: 1 } } },
  ]);
  const activeMap = new Map(active.map((r) => [String(r._id), r.active]));
  const roleOrder = ["student", "teacher", "parent", "admin", "superadmin", "staff", "hr", "receptionist", "admission"];
  const rows = totals
    .map((r) => {
      const role = roleMap.get(String(r._id)) || "unknown";
      const activeCount = activeMap.get(String(r._id)) || 0;
      const pct = r.total ? Math.round((activeCount / r.total) * 100) : 0;
      return { role: role.charAt(0).toUpperCase() + role.slice(1), engagement: pct, label: `${pct}%`, activeCount, total: r.total };
    })
    .filter((r) => r.role.toLowerCase() !== "unknown")
    .sort((a, b) => roleOrder.indexOf(a.role.toLowerCase()) - roleOrder.indexOf(b.role.toLowerCase()));

  return rows.map(({ role, engagement, label }) => ({ role, engagement, label }));
}

async function getUsage({ from, to, schoolId = null }) {
  const schoolFilter = schoolId ? { _id: schoolId } : {};
  const schools = await School.find(schoolFilter, { name: 1 }).lean();
  const schoolIds = schools.map((s) => s._id);

  const [activeUsers, schoolAgg] = await Promise.all([
    User.countDocuments({ schoolId: { $in: schoolIds }, lastLogin: { $gte: from, $lte: to } }),
    User.aggregate([
      { $match: { schoolId: { $in: schoolIds }, lastLogin: { $gte: from, $lte: to } } },
      { $group: { _id: "$schoolId", activeUsers: { $sum: 1 } } },
      { $sort: { activeUsers: -1 } },
      { $limit: 20 },
    ]),
  ]);

  const nameMap = new Map(schools.map((s) => [String(s._id), s.name]));
  const schoolUsage = schoolAgg.map((r) => ({
    schoolId: String(r._id),
    school: nameMap.get(String(r._id)) || "Unknown school",
    activeUsers: r.activeUsers,
    logins: null,
    loginsStatus: "unavailable",
  }));

  const engagedSchools = schoolAgg.length;

  return {
    meta: {
      from: from.toISOString().slice(0, 10),
      to: to.toISOString().slice(0, 10),
      timezone: "UTC",
      note: "Active users are based on lastLogin (proxy). Login counts and module usage are unavailable.",
    },
    summary: {
      activeUsers,
      activeUsersStatus: "proxy_last_login",
      engagedSchools,
      engagedSchoolsStatus: "proxy_last_login",
      successfulLogins: null,
      successfulLoginsStatus: "unavailable",
      moduleAccessEvents: null,
      moduleAccessEventsStatus: "unavailable",
    },
    moduleUsage: { status: "unavailable", items: [] },
    schoolUsage,
    loginActivity: { status: "unavailable", items: [] },
  };
}

async function getOverviewWithRoleEngagement({ from, to, grain = "week", schoolId = null }) {
  const overview = await getOverview({ from, to, grain, schoolId });
  const { schools } = await getSchoolContextMaps();
  const schoolIds = schoolId ? [schoolId] : schools.map((s) => s._id);
  overview.roleEngagement = await getRoleEngagement({ schoolIds, from, to });
  overview.roleEngagementStatus = "proxy_last_login";
  return overview;
}

module.exports = {
  listSchools,
  getSchoolDetail,
  getOverview: getOverviewWithRoleEngagement,
  getUsage,
};

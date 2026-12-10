const mongoose = require("mongoose");
const PlatformAdmin = require("../../models/PlatformAdmin");
const User = require("../../models/User");
const Role = require("../../models/Role");
const RefreshToken = require("../../models/RefreshToken");
const { AdminAuditLog, recordAdminAuditLog } = require("./adminAuditLogModel");
const { recoverSuperAdminAccount } = require("./superadminRecoveryService");
const {
  normalizeEmail,
  emailCaseInsensitiveRegex,
  findExistingUserForEmail,
} = require("../../utils/emailUtils");
const {
  INVITE_EXPIRY_HOURS,
  issueAndSendInvite,
  findAdminByInviteToken,
  isInviteTokenValid,
} = require("./inviteHelpers");
const { permissionRowsEqual } = require("../../utils/permissionRows");

const SELF_PROTECTION_MESSAGE =
  "You cannot delete or deactivate your own Super Admin account.";
const LAST_SUPERADMIN_MESSAGE =
  "Cannot delete or deactivate the last active Super Admin account.";

const PERMISSION_MODULES = [
  "Students",
  "Exams",
  "Gradebook",
  "Fees",
  "HR",
  "Transport",
  "Communication",
  "Admission",
  "Receptionist",
  "Calendar",
  "SIS",
];

const mergePermissionModules = (permissions = []) => {
  const existingMap = new Map();
  for (const row of Array.isArray(permissions) ? permissions : []) {
    const key = String(row?.module || "").trim().toLowerCase();
    if (!key) continue;
    existingMap.set(key, {
      module: row.module,
      view: row.view === true,
      create: row.create === true,
      edit: row.edit === true,
      delete: row.delete === true,
    });
  }

  const merged = PERMISSION_MODULES.map((module) => {
    const existing = existingMap.get(module.toLowerCase());
    return existing
      ? { ...existing, module }
      : { module, view: false, create: false, edit: false, delete: false };
  });

  for (const [key, row] of existingMap.entries()) {
    if (!PERMISSION_MODULES.some((m) => m.toLowerCase() === key)) {
      merged.push(row);
    }
  }

  return merged;
};

const ADMIN_TYPES = [
  "School Admin",
  "Academic Admin",
  "Finance Admin",
  "Support Admin",
];

const generateNextEmployeeId = async () => {
  const year = new Date().getFullYear();
  const prefix = `ADM-${year}-`;
  const pattern = new RegExp(`^ADM-${year}-(\\d+)$`);

  const admins = await PlatformAdmin.find({
    employeeId: { $regex: `^ADM-${year}-` },
  })
    .select("employeeId")
    .lean();

  let maxNum = 0;
  for (const admin of admins) {
    const match = admin.employeeId?.match(pattern);
    if (match) maxNum = Math.max(maxNum, parseInt(match[1], 10));
  }

  return `${prefix}${String(maxNum + 1).padStart(3, "0")}`;
};

const defaultPermissionsForType = (adminType) => {
  const base = PERMISSION_MODULES.map((module) => ({
    module,
    view: false,
    create: false,
    edit: false,
    delete: false,
  }));

  if (adminType === "Academic Admin") {
    return base.map((row) => {
      if (["Students", "Exams", "Gradebook", "SIS"].includes(row.module)) {
        return { ...row, view: true, edit: row.module !== "Students", create: ["Exams", "Gradebook"].includes(row.module) };
      }
      return row;
    });
  }

  if (adminType === "School Admin") {
    return base.map((row) => ({ ...row, view: true, create: true, edit: true }));
  }

  if (adminType === "Finance Admin") {
    return base.map((row) =>
      row.module === "Fees"
        ? { ...row, view: true, create: true, edit: true }
        : row
    );
  }

  return base;
};

const PASSWORD_MIN_LENGTH = 8;

const validatePermissions = (adminType, permissions = []) => {
  const issues = [];
  const finance = permissions.find((p) => p.module === "Fees");

  if (adminType === "Academic Admin" && finance && (finance.view || finance.create || finance.edit || finance.delete)) {
    issues.push("Finance access disabled for Academic Admin.");
  }

  return issues;
};

exports.getMeta = async (req, res) => {
  try {
    const institution = await require("../institution/institutionModel").findOne().lean();
    const schoolName =
      institution?.identity?.schoolName || "Veda International School";

    res.json({
      success: true,
      data: {
        adminTypes: ADMIN_TYPES,
        departments: ["Academic", "Finance", "Operations", "IT", "Administration"],
        schools: [schoolName],
        campuses: ["Main Campus", "East Campus", "West Campus"],
        scopes: [
          "All Grades",
          "Grade 9-12 Only",
          "Grade 6-8 Only",
          "Assigned School Only",
        ],
        permissionModules: PERMISSION_MODULES,
      },
    });
  } catch (error) {
    console.error("getMeta error:", error);
    res.status(500).json({ success: false, message: "Failed to load metadata" });
  }
};

exports.listAdmins = async (req, res) => {
  try {
    const { search = "", adminType = "", status = "" } = req.query;
    const filter = {};

    if (adminType) filter.adminType = adminType;
    if (status === "draft") {
      filter.isDraft = true;
    } else if (status === "active" || status === "inactive") {
      filter.isDraft = false;
      filter.status = status;
    }
    if (req.query.inviteStatus) filter.inviteStatus = req.query.inviteStatus;
    if (search) {
      filter.$or = [
        { fullName: { $regex: search, $options: "i" } },
        { email: { $regex: search, $options: "i" } },
        { employeeId: { $regex: search, $options: "i" } },
      ];
    }

    const scoped = await scopeToRequesterSchool(req, filter);
    if (scoped.refused) {
      return res.status(403).json(NO_SCHOOL_CONTEXT);
    }

    const admins = await PlatformAdmin.find(scoped.filter).sort({ createdAt: -1 }).lean();
    const userIds = admins.map((a) => a.userId).filter(Boolean);
    const linkedUsers = userIds.length
      ? await User.find({ _id: { $in: userIds } })
          .select("_id roleId email status")
          .populate("roleId", "name")
          .lean()
      : [];
    const userById = new Map(linkedUsers.map((u) => [String(u._id), u]));

    const enriched = admins.map((admin) => {
      const targetUser = admin.userId ? userById.get(String(admin.userId)) : null;
      return attachAccountFlags(req, admin, targetUser);
    });

    res.json({ success: true, data: enriched });
  } catch (error) {
    console.error("listAdmins error:", error);
    res.status(500).json({ success: false, message: "Failed to fetch admins" });
  }
};

exports.getAdmin = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(String(req.params.id || ""))) {
      return res.status(400).json({ success: false, message: "Invalid admin ID" });
    }

    const scoped = await scopeToRequesterSchool(req, { _id: req.params.id });
    if (scoped.refused) {
      return res.status(403).json(NO_SCHOOL_CONTEXT);
    }

    // A record belonging to another school simply fails to match and is
    // reported as not found, so this endpoint cannot be used to probe for the
    // existence of another tenant's admins.
    const admin = await PlatformAdmin.findOne(scoped.filter)
      .select("+initialPassword")
      .lean();
    if (!admin) {
      return res.status(404).json({ success: false, message: "Admin not found" });
    }

    const targetUser = await loadLinkedUser(admin);
    const { initialPassword, ...adminData } = admin;
    adminData.permissions = mergePermissionModules(adminData.permissions);
    res.json({
      success: true,
      data: {
        ...attachAccountFlags(req, adminData, targetUser),
        ...(initialPassword ? { password: initialPassword } : {}),
      },
    });
  } catch (error) {
    console.error("getAdmin error:", error);
    res.status(500).json({ success: false, message: "Failed to fetch admin" });
  }
};

exports.getNextEmployeeId = async (req, res) => {
  try {
    const employeeId = await generateNextEmployeeId();
    res.json({ success: true, data: { employeeId } });
  } catch (error) {
    console.error("getNextEmployeeId error:", error);
    res.status(500).json({ success: false, message: "Failed to generate employee ID" });
  }
};

/**
 * The requesting superadmin's own school, read from the authenticated user
 * document that authMiddleware resolved from the database. Never from the body.
 * Returns null when the account is not linked to a school.
 */
const requesterSchoolId = (req) => {
  const id = req.user?.schoolId;
  return id && mongoose.isValidObjectId(String(id)) ? id : null;
};

const NO_SCHOOL_CONTEXT = {
  success: false,
  code: "NO_SCHOOL_CONTEXT",
  message: "Your account is not linked to a school. Complete onboarding first.",
};

/**
 * Builds a PlatformAdmin query restricted to the requesting superadmin's school.
 *
 * Membership is resolved through the linked login User's schoolId, NOT through
 * PlatformAdmin.schoolId. That column is not trustworthy: on the existing data
 * several records carry a schoolId that contradicts their own user's schoolId,
 * and one school name is stamped across many unrelated schools. Trusting it
 * would concentrate every leak into a single tenant's view. The user document is
 * the authoritative tenant, so the filter is built from it.
 *
 * Records that cannot be tied to a school this way are handled explicitly. A
 * draft admin has no login account, so for those the stamped
 * PlatformAdmin.schoolId is the only tenant available. Anything else that
 * matches neither branch — for example an admin whose linked user was deleted —
 * stays invisible, which is fail-closed: such an account cannot authenticate.
 */
const scopeToRequesterSchool = async (req, extra = {}) => {
  const schoolId = requesterSchoolId(req);
  if (!schoolId) return { refused: true };

  const users = await User.find({ schoolId }).select("_id").lean();

  return {
    refused: false,
    filter: {
      $and: [
        extra,
        {
          $or: [
            { userId: { $in: users.map((u) => u._id) } },
            { userId: { $exists: false }, schoolId },
            { userId: null, schoolId },
          ],
        },
      ],
    },
  };
};

const rollbackCreatedAdmin = async (adminId, userId) => {
  if (adminId) {
    await PlatformAdmin.findByIdAndDelete(adminId).catch(() => {});
  }
  if (userId) {
    await User.findByIdAndDelete(userId).catch(() => {});
  }
};

const loadLinkedUser = async (admin) => {
  if (!admin) return null;
  if (admin.userId) {
    return User.findById(admin.userId)
      .select("_id email status schoolId roleId")
      .populate("roleId", "name")
      .lean();
  }
  const normalized = normalizeEmail(admin.email);
  if (!normalized) return null;
  return User.findOne({ email: emailCaseInsensitiveRegex(normalized) })
    .select("_id email status schoolId roleId")
    .populate("roleId", "name")
    .lean();
};

const isSelfTarget = (req, admin, targetUser) => {
  const actorUserId = req.user?.userId ? String(req.user.userId) : null;
  const actorEmail = normalizeEmail(req.user?.email);
  const targetUserId = targetUser?._id
    ? String(targetUser._id)
    : admin?.userId
      ? String(admin.userId)
      : null;

  if (actorUserId && targetUserId && actorUserId === targetUserId) {
    return true;
  }
  if (actorEmail && admin?.email && normalizeEmail(admin.email) === actorEmail) {
    return true;
  }
  return false;
};

const attachAccountFlags = (req, admin, targetUser) => {
  const accountRole = targetUser?.roleId?.name
    ? String(targetUser.roleId.name).toLowerCase()
    : null;
  return {
    ...admin,
    isSelf: isSelfTarget(req, admin, targetUser),
    isSuperAdmin: accountRole === "superadmin",
    accountRole,
  };
};

const isLastActiveSuperAdmin = async (targetUser) => {
  if (!targetUser) return false;
  const superAdminRole = await Role.findOne({ name: "superadmin" })
    .select("_id")
    .lean();
  if (!superAdminRole) return true;

  const schoolScope = targetUser.schoolId
    ? { schoolId: targetUser.schoolId }
    : { $or: [{ schoolId: null }, { schoolId: { $exists: false } }] };

  const activeCount = await User.countDocuments({
    roleId: superAdminRole._id,
    status: "active",
    ...schoolScope,
  });

  return activeCount <= 1;
};

const checkDestructiveActionGuard = async (req, admin, targetUser) => {
  if (isSelfTarget(req, admin, targetUser)) {
    return { allowed: false, status: 403, message: SELF_PROTECTION_MESSAGE };
  }

  const targetRole = String(targetUser?.roleId?.name || "").toLowerCase();
  if (targetRole === "superadmin" && targetUser?.status === "active") {
    const lastActive = await isLastActiveSuperAdmin(targetUser);
    if (lastActive) {
      return { allowed: false, status: 403, message: LAST_SUPERADMIN_MESSAGE };
    }
  }

  return { allowed: true };
};

const syncUserActivationStatus = async (userId, status) => {
  if (!userId) return;
  const update =
    status === "inactive"
      ? { $set: { status: "inactive", activeSession: null } }
      : { $set: { status: "active" } };
  await User.findByIdAndUpdate(userId, update);
  if (status === "inactive") {
    await RefreshToken.updateMany(
      { userId, revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );
  }
};

const buildActorAuditFields = (req, targetAdmin, targetUser) => ({
  actorId: req.user?.userId || null,
  actorEmail: req.user?.email || "",
  actorRole: req.user?.role || "superadmin",
  targetId: targetAdmin._id,
  targetUserId: targetUser?._id || targetAdmin.userId || null,
  targetEmail: targetAdmin.email || targetUser?.email || "",
  targetRole: String(targetUser?.roleId?.name || "admin").toLowerCase(),
  schoolId: req.user?.schoolId || targetUser?.schoolId || targetAdmin.schoolId || null,
  ipAddress: req.ip || req.connection?.remoteAddress || null,
});

exports.createAdmin = async (req, res) => {
  let createdAdminId = null;
  let createdUserId = null;
  let storedInitialPassword = null;

  try {
    const payload = req.body;
    const normalizedEmail = normalizeEmail(payload.email);
    if (!normalizedEmail) {
      return res.status(400).json({ success: false, message: "Valid email is required" });
    }
    const existing = await PlatformAdmin.findOne({
      email: emailCaseInsensitiveRegex(normalizedEmail),
      isDraft: false,
    });
    if (existing && !payload.isDraft) {
      return res.status(400).json({ success: false, message: "Admin with this email already exists" });
    }

    const permissions =
      payload.permissions?.length > 0
        ? payload.permissions
        : defaultPermissionsForType(payload.adminType);

    const conflicts = validatePermissions(payload.adminType, permissions);
    if (conflicts.length && payload.strictValidate) {
      return res.status(400).json({ success: false, message: conflicts[0], conflicts });
    }

    const isInviteFlow = payload.sendInvite && !payload.isDraft;

    // The creating superadmin's own school is the ONLY authority for the new
    // admin's tenant. It is read from the authenticated user document that
    // authMiddleware resolved from the database, never from the request body,
    // so one school can never stamp an admin into another.
    const creatorSchoolId =
      req.user?.schoolId && mongoose.isValidObjectId(String(req.user.schoolId))
        ? req.user.schoolId
        : null;

    if (!payload.isDraft) {
      // Fail closed rather than mint another account that can never reach any
      // school data (an admin with no schoolId is refused by requireSchoolContext).
      if (!creatorSchoolId) {
        return res.status(403).json({
          success: false,
          code: "NO_SCHOOL_CONTEXT",
          message:
            "Your account is not linked to a school. Complete onboarding before creating admins.",
        });
      }

      const password = (payload.password || payload.tempPassword || "").trim();
      if (!password || password.length < PASSWORD_MIN_LENGTH) {
        return res.status(400).json({
          success: false,
          message: `Password is required and must be at least ${PASSWORD_MIN_LENGTH} characters`,
        });
      }
      storedInitialPassword = password;

      const adminRole = await Role.findOne({ name: "admin" });
      if (!adminRole) {
        return res.status(500).json({ success: false, message: "Admin role not configured" });
      }

      const existingUser = await findExistingUserForEmail(User, normalizedEmail);
      if (existingUser) {
        return res.status(409).json({ success: false, message: "User with this email already exists" });
      }

      const user = await User.create({
        name: payload.fullName,
        email: normalizedEmail,
        password,
        roleId: adminRole._id,
        schoolId: creatorSchoolId,
        status: isInviteFlow ? "inactive" : payload.status || "active",
      });
      createdUserId = user._id;
    }

    const employeeId =
      payload.employeeId?.trim() || (await generateNextEmployeeId());

    const admin = await PlatformAdmin.create({
      userId: createdUserId,
      fullName: payload.fullName,
      email: normalizedEmail,
      phone: payload.phone,
      employeeId,
      department: payload.department,
      designation: payload.designation,
      adminType: payload.adminType,
      school: payload.school,
      // Stamped even for drafts (where no login User exists yet) so a later
      // invite-accept still knows which school the admin belongs to.
      schoolId: creatorSchoolId || undefined,
      campus: payload.campus,
      scope: payload.scope,
      permissions,
      inviteStatus: isInviteFlow ? "pending" : payload.isDraft ? "pending" : "accepted",
      status: payload.isDraft ? "inactive" : isInviteFlow ? "inactive" : payload.status || "active",
      isDraft: !!payload.isDraft,
      ...(storedInitialPassword ? { initialPassword: storedInitialPassword } : {}),
    });
    createdAdminId = admin._id;

    if (isInviteFlow) {
      try {
        await issueAndSendInvite(admin, req);
      } catch (inviteError) {
        await rollbackCreatedAdmin(createdAdminId, createdUserId);
        createdAdminId = null;
        createdUserId = null;
        console.error("createAdmin invite email error:", inviteError);
        return res.status(500).json({
          success: false,
          message:
            inviteError.message ||
            "Failed to send invitation email. Admin was not created. Check email configuration.",
        });
      }
    }

    const responseAdmin = await PlatformAdmin.findById(admin._id).lean();
    res.status(201).json({
      success: true,
      data: responseAdmin,
      message: isInviteFlow ? "Invitation email sent successfully" : undefined,
    });
  } catch (error) {
    if (createdAdminId || createdUserId) {
      await rollbackCreatedAdmin(createdAdminId, createdUserId);
    }
    console.error("createAdmin error:", error);
    res.status(500).json({ success: false, message: error.message || "Failed to create admin" });
  }
};

exports.updateAdmin = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(String(req.params.id || ""))) {
      return res.status(400).json({ success: false, message: "Invalid admin ID" });
    }

    if (req.user?.userId && String(req.params.id) === String(req.user.userId)) {
      if (req.body?.status === "inactive" || req.body?.isDraft === true) {
        return res.status(403).json({ success: false, message: SELF_PROTECTION_MESSAGE });
      }
    }

    const scoped = await scopeToRequesterSchool(req, { _id: req.params.id });
    if (scoped.refused) {
      return res.status(403).json(NO_SCHOOL_CONTEXT);
    }

    const admin = await PlatformAdmin.findOne(scoped.filter);
    if (!admin) {
      return res.status(404).json({ success: false, message: "Admin not found" });
    }

    const targetUser = await loadLinkedUser(admin);
    const payload = req.body || {};

    if (payload.status !== undefined) {
      if (!["active", "inactive"].includes(payload.status)) {
        return res.status(400).json({ success: false, message: "Invalid status" });
      }
      if (payload.status === "inactive") {
        const guard = await checkDestructiveActionGuard(req, admin, targetUser);
        if (!guard.allowed) {
          return res.status(guard.status).json({ success: false, message: guard.message });
        }
      }
    }

    if (payload.isDraft === true && isSelfTarget(req, admin, targetUser)) {
      return res.status(403).json({ success: false, message: SELF_PROTECTION_MESSAGE });
    }

    const permissions = payload.permissions || admin.permissions;
    const permissionsChanged =
      Array.isArray(payload.permissions) &&
      !permissionRowsEqual(admin.permissions, payload.permissions);
    const conflicts = validatePermissions(payload.adminType || admin.adminType, permissions);
    if (conflicts.length && payload.strictValidate) {
      return res.status(400).json({ success: false, message: conflicts[0], conflicts });
    }

    const normalizedEmail = payload.email !== undefined ? normalizeEmail(payload.email) : undefined;
    if (normalizedEmail && normalizedEmail !== normalizeEmail(admin.email)) {
      const dup = await PlatformAdmin.findOne({
        email: emailCaseInsensitiveRegex(normalizedEmail),
        _id: { $ne: admin._id },
        isDraft: false,
      });
      if (dup) {
        return res.status(409).json({ success: false, message: "Email already in use" });
      }
      const userDup = await findExistingUserForEmail(User, normalizedEmail, admin.userId);
      if (userDup) {
        return res.status(409).json({ success: false, message: "Email is already registered to another user account" });
      }
    }

    const previousStatus = admin.status;
    Object.assign(admin, {
      fullName: payload.fullName ?? admin.fullName,
      email: normalizedEmail ?? admin.email,
      phone: payload.phone ?? admin.phone,
      employeeId: payload.employeeId ?? admin.employeeId,
      department: payload.department ?? admin.department,
      designation: payload.designation ?? admin.designation,
      adminType: payload.adminType ?? admin.adminType,
      school: payload.school ?? admin.school,
      campus: payload.campus ?? admin.campus,
      scope: payload.scope ?? admin.scope,
      permissions,
      isDraft: payload.isDraft ?? admin.isDraft,
      inviteStatus: admin.inviteStatus,
      ...(payload.status ? { status: payload.status } : {}),
    });

    if (permissionsChanged) {
      admin.permissionsVersion = Number(admin.permissionsVersion || 0) + 1;
      admin.permissionsUpdatedAt = new Date();
    }

    if (payload.sendInvite && !admin.isDraft && admin.inviteStatus !== "accepted") {
      await issueAndSendInvite(admin, req);
    }

    if (admin.userId) {
      await User.findByIdAndUpdate(admin.userId, {
        name: admin.fullName,
        email: admin.email,
      });
      if (payload.status) {
        await syncUserActivationStatus(admin.userId, payload.status);
      }
    }

    await admin.save();

    if (payload.status && payload.status !== previousStatus) {
      await recordAdminAuditLog({
        action: payload.status === "inactive" ? "DEACTIVATE_ADMIN" : "REACTIVATE_ADMIN",
        ...buildActorAuditFields(req, admin, targetUser),
        metadata: { via: "updateAdmin", previousStatus, nextStatus: payload.status },
      });
    }

    res.json({ success: true, data: attachAccountFlags(req, admin.toObject(), targetUser) });
  } catch (error) {
    console.error("updateAdmin error:", error);
    res.status(500).json({ success: false, message: "Failed to update admin" });
  }
};

exports.updateStatus = async (req, res) => {
  try {
    const { status } = req.body || {};
    if (!["active", "inactive"].includes(status)) {
      return res.status(400).json({ success: false, message: "Invalid status" });
    }

    if (req.user?.userId && String(req.params.id) === String(req.user.userId) && status === "inactive") {
      return res.status(403).json({ success: false, message: SELF_PROTECTION_MESSAGE });
    }

    if (!mongoose.isValidObjectId(String(req.params.id || ""))) {
      return res.status(400).json({ success: false, message: "Invalid admin ID" });
    }

    const scoped = await scopeToRequesterSchool(req, { _id: req.params.id });
    if (scoped.refused) {
      return res.status(403).json(NO_SCHOOL_CONTEXT);
    }

    const existing = await PlatformAdmin.findOne(scoped.filter);
    if (!existing) {
      return res.status(404).json({ success: false, message: "Admin not found" });
    }
    if (existing.isDraft) {
      return res.status(400).json({
        success: false,
        message: "Cannot change activation status while the admin is still a draft.",
      });
    }

    const targetUser = await loadLinkedUser(existing);

    if (status === "inactive") {
      const guard = await checkDestructiveActionGuard(req, existing, targetUser);
      if (!guard.allowed) {
        return res.status(guard.status).json({ success: false, message: guard.message });
      }
    }

    const previousStatus = existing.status;
    const admin = await PlatformAdmin.findByIdAndUpdate(
      existing._id,
      { status },
      { new: true }
    );
    if (!admin) {
      return res.status(404).json({ success: false, message: "Admin not found" });
    }

    const linkedUserId = admin.userId || targetUser?._id;
    if (linkedUserId) {
      await syncUserActivationStatus(linkedUserId, status);
    }

    await recordAdminAuditLog({
      action: status === "inactive" ? "DEACTIVATE_ADMIN" : "REACTIVATE_ADMIN",
      ...buildActorAuditFields(req, admin, targetUser),
      metadata: { previousStatus, nextStatus: status },
    });

    res.json({
      success: true,
      data: attachAccountFlags(req, admin.toObject(), targetUser),
    });
  } catch (error) {
    console.error("updateStatus error:", error);
    res.status(500).json({ success: false, message: "Failed to update status" });
  }
};

exports.deleteAdmin = async (req, res) => {
  try {
    if (req.user?.userId && String(req.params.id) === String(req.user.userId)) {
      return res.status(403).json({ success: false, message: SELF_PROTECTION_MESSAGE });
    }

    if (!mongoose.isValidObjectId(String(req.params.id || ""))) {
      return res.status(400).json({ success: false, message: "Invalid admin ID" });
    }

    const scoped = await scopeToRequesterSchool(req, { _id: req.params.id });
    if (scoped.refused) {
      return res.status(403).json(NO_SCHOOL_CONTEXT);
    }

    const existing = await PlatformAdmin.findOne(scoped.filter);
    if (!existing) {
      return res.status(404).json({ success: false, message: "Admin not found" });
    }

    const targetUser = await loadLinkedUser(existing);
    const guard = await checkDestructiveActionGuard(req, existing, targetUser);
    if (!guard.allowed) {
      return res.status(guard.status).json({ success: false, message: guard.message });
    }

    await PlatformAdmin.deleteOne({ _id: existing._id });

    if (targetUser?._id) {
      await RefreshToken.deleteMany({ userId: targetUser._id });
      await User.deleteOne({ _id: targetUser._id });
    }

    await recordAdminAuditLog({
      action: "DELETE_ADMIN",
      ...buildActorAuditFields(req, existing, targetUser),
      metadata: {
        deletedEmail: existing.email,
        deletedEmployeeId: existing.employeeId || null,
        wasDraft: Boolean(existing.isDraft),
      },
    });

    res.json({
      success: true,
      message: "Admin account deleted successfully",
      data: { _id: existing._id },
    });
  } catch (error) {
    console.error("deleteAdmin error:", error);
    res.status(500).json({ success: false, message: "Failed to delete admin" });
  }
};

exports.recoverAdmin = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(String(req.params.id || ""))) {
      return res.status(400).json({ success: false, message: "Invalid admin ID" });
    }

    const scoped = await scopeToRequesterSchool(req, { _id: req.params.id });
    if (scoped.refused) {
      return res.status(403).json(NO_SCHOOL_CONTEXT);
    }

    const existing = await PlatformAdmin.findOne(scoped.filter).lean();
    if (!existing) {
      return res.status(404).json({ success: false, message: "Admin not found" });
    }

    const result = await recoverSuperAdminAccount({
      targetAdminId: existing._id,
      actorUserId: req.user.userId,
      reason: req.body?.reason || "Authorized Super Admin recovery",
      ipAddress: req.ip || req.connection?.remoteAddress || null,
      source: "api",
    });

    res.json({
      success: true,
      message: "Super Admin account recovered successfully",
      data: result.platformAdmin,
      auditLog: result.auditLog,
    });
  } catch (error) {
    const status = error.statusCode || 500;
    res.status(status).json({
      success: false,
      code: error.code,
      message: error.message || "Failed to recover Super Admin account",
    });
  }
};

exports.listAuditLogs = async (req, res) => {
  try {
    const schoolId = requesterSchoolId(req);
    if (!schoolId) {
      return res.status(403).json(NO_SCHOOL_CONTEXT);
    }
    const limit = Math.min(Math.max(parseInt(req.query.limit || "50", 10) || 50, 1), 200);
    const logs = await AdminAuditLog.find({ schoolId })
      .sort({ timestamp: -1 })
      .limit(limit)
      .lean();
    res.json({ success: true, data: logs });
  } catch (error) {
    console.error("listAuditLogs error:", error);
    res.status(500).json({ success: false, message: "Failed to fetch audit logs" });
  }
};

exports.validateAccess = async (req, res) => {
  try {
    const { email, adminType, school, campus, scope, permissions } = req.body;

    const checks = [];

    const normalizedEmail = normalizeEmail(email);
    const dup = normalizedEmail
      ? await PlatformAdmin.findOne({
          email: emailCaseInsensitiveRegex(normalizedEmail),
          isDraft: false,
        })
      : null;
    const existingUser = normalizedEmail
      ? await findExistingUserForEmail(User, normalizedEmail)
      : null;
    const hasEmailConflict = !!(dup || existingUser);
    checks.push({
      id: "email",
      title: "Email not duplicate",
      passed: !hasEmailConflict,
      description: hasEmailConflict
        ? "An account with this email already exists."
        : "No existing account found for this email.",
    });

    checks.push({
      id: "scope",
      title: "School scope valid",
      passed: !!(school && scope),
      description: school && scope
        ? "Access restricted to selected campus and grades."
        : "Select school and scope to validate access.",
    });

    const conflicts = validatePermissions(adminType, permissions);
    checks.push({
      id: "permissions",
      title: "No permission conflict",
      passed: conflicts.length === 0,
      description: conflicts[0] || "Finance access disabled for Academic Admin.",
    });

    res.json({
      success: true,
      data: {
        checks,
        allPassed: checks.every((c) => c.passed),
        campus,
        scope,
      },
    });
  } catch (error) {
    console.error("validateAccess error:", error);
    res.status(500).json({ success: false, message: "Validation failed" });
  }
};

exports.getDefaultPermissions = async (req, res) => {
  try {
    const { adminType = "Academic Admin" } = req.query;
    res.json({
      success: true,
      data: defaultPermissionsForType(adminType),
    });
  } catch (error) {
    res.status(500).json({ success: false, message: "Failed to load permissions" });
  }
};

exports.sendInvite = async (req, res) => {
  try {
    const scoped = await scopeToRequesterSchool(req, { _id: req.params.id });
    if (scoped.refused) {
      return res.status(403).json(NO_SCHOOL_CONTEXT);
    }

    const admin = await PlatformAdmin.findOne(scoped.filter);
    if (!admin || admin.isDraft) {
      return res.status(404).json({ success: false, message: "Admin not found" });
    }
    if (admin.inviteStatus === "accepted") {
      return res.status(400).json({ success: false, message: "Invitation already accepted" });
    }

    await issueAndSendInvite(admin, req);
    const data = await PlatformAdmin.findById(admin._id).lean();
    res.json({ success: true, data, message: "Invitation email sent successfully" });
  } catch (error) {
    console.error("sendInvite error:", error);
    res.status(500).json({
      success: false,
      message: error.message || "Failed to send invitation email",
    });
  }
};

exports.resendInvite = async (req, res) => {
  return exports.sendInvite(req, res);
};

exports.validateInviteToken = async (req, res) => {
  try {
    const token = req.query.token || req.body?.token;
    const admin = await findAdminByInviteToken(token);

    if (!admin) {
      return res.status(404).json({ success: false, message: "Invalid or expired invitation link" });
    }
    if (admin.inviteStatus === "accepted") {
      return res.status(400).json({ success: false, message: "This invitation has already been accepted" });
    }
    if (!isInviteTokenValid(admin)) {
      return res.status(400).json({ success: false, message: "Invitation link has expired" });
    }

    res.json({
      success: true,
      data: {
        fullName: admin.fullName,
        email: admin.email,
        adminType: admin.adminType,
        school: admin.school,
        campus: admin.campus,
        scope: admin.scope,
        expiresAt: admin.inviteTokenExpiresAt,
        expiresInHours: INVITE_EXPIRY_HOURS(),
        passwordPreSet: !!admin.userId,
      },
    });
  } catch (error) {
    console.error("validateInviteToken error:", error);
    res.status(500).json({ success: false, message: "Failed to validate invitation" });
  }
};

exports.acceptInvite = async (req, res) => {
  try {
    const { token, password } = req.body;
    if (!token) {
      return res.status(400).json({ success: false, message: "Invitation token is required" });
    }

    const admin = await findAdminByInviteToken(token);
    if (!admin) {
      return res.status(404).json({ success: false, message: "Invalid or expired invitation link" });
    }
    if (admin.inviteStatus === "accepted") {
      return res.status(400).json({ success: false, message: "This invitation has already been accepted" });
    }
    if (!isInviteTokenValid(admin)) {
      return res.status(400).json({ success: false, message: "Invitation link has expired" });
    }

    const adminRole = await Role.findOne({ name: "admin" });
    if (!adminRole) {
      return res.status(500).json({ success: false, message: "Admin role not configured" });
    }

    const passwordPreSet = !!admin.userId;
    if (!passwordPreSet && (!password || password.length < PASSWORD_MIN_LENGTH)) {
      return res.status(400).json({
        success: false,
        message: `Password must be at least ${PASSWORD_MIN_LENGTH} characters`,
      });
    }

    let user;
    if (admin.userId) {
      user = await User.findById(admin.userId);
      if (user) {
        if (password && password.length >= PASSWORD_MIN_LENGTH) {
          user.password = password;
          admin.initialPassword = password;
        }
        user.status = "active";
        // Repair accounts minted before schoolId was recorded. An existing
        // schoolId is never overwritten — that could relocate a live account
        // into a different school.
        if (!user.schoolId && admin.schoolId) {
          user.schoolId = admin.schoolId;
        }
        await user.save();
      }
    }

    if (!user) {
      const normalizedAdminEmail = normalizeEmail(admin.email);
      const existingUser = await findExistingUserForEmail(User, normalizedAdminEmail);
      if (existingUser) {
        return res.status(409).json({ success: false, message: "An account with this email already exists" });
      }
      user = await User.create({
        name: admin.fullName,
        email: normalizedAdminEmail,
        password,
        roleId: adminRole._id,
        schoolId: admin.schoolId || undefined,
        status: "active",
      });
      admin.userId = user._id;
      if (password && password.length >= PASSWORD_MIN_LENGTH) {
        admin.initialPassword = password;
      }
    }

    admin.inviteStatus = "accepted";
    admin.status = "active";
    admin.acceptedAt = new Date();
    admin.inviteToken = undefined;
    admin.inviteTokenExpiresAt = undefined;
    await admin.save();

    // Generate login session for automatic authentication
    let authSession = null;
    try {
      const populatedUser = await User.findById(user._id).populate("roleId");
      const { buildFullAuthSession } = require("../../utils/authTokens");
      authSession = await buildFullAuthSession(populatedUser);
    } catch (sessionError) {
      console.error("Error creating auth session:", sessionError);
    }

    res.json({
      success: true,
      message: passwordPreSet
        ? "Invitation accepted. Sign in with the password set by your administrator. You can change it after logging in."
        : "Invitation accepted successfully. You can now sign in.",
      data: {
        email: admin.email,
        fullName: admin.fullName,
        passwordPreSet,
      },
      session: authSession,
    });
  } catch (error) {
    console.error("acceptInvite error:", error);
    res.status(500).json({ success: false, message: error.message || "Failed to accept invitation" });
  }
};

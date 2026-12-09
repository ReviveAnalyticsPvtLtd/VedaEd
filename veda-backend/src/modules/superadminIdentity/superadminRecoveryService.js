const crypto = require("crypto");
const mongoose = require("mongoose");
const User = require("../../models/User");
const PlatformAdmin = require("../../models/PlatformAdmin");
const {
  normalizeEmail,
  emailCaseInsensitiveRegex,
} = require("../../utils/emailUtils");
const { recordAdminAuditLog } = require("./adminAuditLogModel");

const MIN_RECOVERY_KEY_LENGTH = 16;

const createAuthError = (message, statusCode = 403, code = "RECOVERY_UNAUTHORIZED") => {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  return err;
};

const safeKeyEquals = (provided, expected) => {
  if (!provided || !expected) return false;
  const a = Buffer.from(String(provided), "utf8");
  const b = Buffer.from(String(expected), "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
};

async function authorizeRecovery({ actorUserId, recoveryKey }) {
  if (actorUserId) {
    if (!mongoose.isValidObjectId(String(actorUserId))) {
      throw createAuthError("Invalid actor user ID", 400, "INVALID_ACTOR");
    }
    const actor = await User.findById(actorUserId)
      .select("_id email status schoolId roleId")
      .populate("roleId", "name")
      .lean();

    if (!actor) {
      throw createAuthError("Actor user not found", 401, "ACTOR_NOT_FOUND");
    }
    if (actor.status !== "active") {
      throw createAuthError(
        "Inactive accounts cannot authorize recovery.",
        403,
        "ACTOR_INACTIVE"
      );
    }
    const actorRole = String(actor.roleId?.name || "").toLowerCase();
    if (actorRole !== "superadmin") {
      throw createAuthError(
        "SuperAdmin access required to recover a Super Admin account.",
        403,
        "FORBIDDEN"
      );
    }
    return { mode: "superadmin", actor };
  }

  const configuredKey = process.env.SUPERADMIN_RECOVERY_KEY || "";
  if (
    configuredKey.length < MIN_RECOVERY_KEY_LENGTH ||
    !safeKeyEquals(recoveryKey, configuredKey)
  ) {
    throw createAuthError(
      "Unauthorized recovery attempt. Valid Super Admin authorization or configured recovery key is required.",
      403,
      "RECOVERY_UNAUTHORIZED"
    );
  }

  return { mode: "operator_key", actor: null };
}

/**
 * Restores an existing deactivated Super Admin account in-place without
 * deleting or recreating it, preserving identity, permissions, and school data.
 */
async function recoverSuperAdminAccount({
  targetAdminId = null,
  targetUserId = null,
  email = null,
  actorUserId = null,
  recoveryKey = null,
  reason = "",
  ipAddress = null,
  source = null,
}) {
  const auth = await authorizeRecovery({ actorUserId, recoveryKey });

  const cleanReason = String(reason || "").trim();
  if (auth.mode === "operator_key" && !cleanReason) {
    throw createAuthError(
      "A recovery reason is required for operator recovery.",
      400,
      "REASON_REQUIRED"
    );
  }

  let platformAdmin = null;
  let targetUser = null;

  if (targetAdminId) {
    if (!mongoose.isValidObjectId(String(targetAdminId))) {
      throw createAuthError("Invalid admin ID", 400, "INVALID_ID");
    }
    platformAdmin = await PlatformAdmin.findById(targetAdminId).lean();
    if (!platformAdmin) {
      throw createAuthError("Admin account not found", 404, "NOT_FOUND");
    }
    if (platformAdmin.userId) {
      targetUser = await User.findById(platformAdmin.userId)
        .populate("roleId", "name")
        .lean();
    }
    if (!targetUser && platformAdmin.email) {
      targetUser = await User.findOne({
        email: emailCaseInsensitiveRegex(normalizeEmail(platformAdmin.email)),
      })
        .populate("roleId", "name")
        .lean();
    }
  } else if (targetUserId) {
    if (!mongoose.isValidObjectId(String(targetUserId))) {
      throw createAuthError("Invalid user ID", 400, "INVALID_ID");
    }
    targetUser = await User.findById(targetUserId)
      .populate("roleId", "name")
      .lean();
  } else if (email) {
    const normalized = normalizeEmail(email);
    if (!normalized) {
      throw createAuthError("Valid email is required", 400, "INVALID_EMAIL");
    }
    targetUser = await User.findOne({
      email: emailCaseInsensitiveRegex(normalized),
    })
      .populate("roleId", "name")
      .lean();
  } else {
    throw createAuthError(
      "Target Super Admin identifier (targetAdminId, targetUserId, or email) is required.",
      400,
      "MISSING_TARGET"
    );
  }

  if (!targetUser) {
    throw createAuthError("Target Super Admin user not found", 404, "NOT_FOUND");
  }

  const targetRole = String(targetUser.roleId?.name || "").toLowerCase();
  if (targetRole !== "superadmin") {
    throw createAuthError(
      "Recovery procedure applies only to Super Admin accounts.",
      400,
      "NOT_SUPERADMIN"
    );
  }

  if (auth.mode === "superadmin") {
    const actorSchool = auth.actor.schoolId ? String(auth.actor.schoolId) : null;
    const targetSchool = targetUser.schoolId ? String(targetUser.schoolId) : null;
    if (targetSchool && actorSchool !== targetSchool) {
      throw createAuthError("Admin not found", 404, "NOT_FOUND");
    }
  }

  if (!platformAdmin) {
    platformAdmin = await PlatformAdmin.findOne({
      $or: [
        { userId: targetUser._id },
        { email: emailCaseInsensitiveRegex(normalizeEmail(targetUser.email)), isDraft: false },
      ],
    }).lean();
  }

  const previousUserStatus = targetUser.status;
  const previousAdminStatus = platformAdmin?.status || null;
  const needsUserRestore = targetUser.status !== "active";
  const needsAdminRestore = Boolean(platformAdmin && platformAdmin.status !== "active");

  if (!needsUserRestore && !needsAdminRestore) {
    throw createAuthError(
      "Super Admin account is already active.",
      400,
      "ALREADY_ACTIVE"
    );
  }

  if (needsUserRestore) {
    await User.updateOne(
      { _id: targetUser._id },
      { $set: { status: "active" } }
    );
  }

  if (needsAdminRestore) {
    await PlatformAdmin.updateOne(
      { _id: platformAdmin._id },
      { $set: { status: "active" } }
    );
  }

  const updatedUser = await User.findById(targetUser._id)
    .select("-password -activeSession")
    .populate("roleId", "name")
    .lean();

  const updatedPlatformAdmin = platformAdmin
    ? await PlatformAdmin.findById(platformAdmin._id).lean()
    : null;

  const auditLog = await recordAdminAuditLog({
    action: "RECOVER_SUPERADMIN",
    actorId: auth.actor?._id || null,
    actorEmail: auth.actor?.email || "operator-recovery",
    actorRole: auth.actor ? "superadmin" : "operator",
    targetId: platformAdmin?._id || targetUser._id,
    targetUserId: targetUser._id,
    targetEmail: targetUser.email,
    targetRole: "superadmin",
    schoolId: targetUser.schoolId || null,
    reason: cleanReason || "Authorized Super Admin recovery",
    ipAddress,
    metadata: {
      source: source || (auth.mode === "superadmin" ? "api" : "cli"),
      authorizationMode: auth.mode,
      previousUserStatus,
      previousAdminStatus,
    },
  });

  return {
    user: updatedUser,
    platformAdmin: updatedPlatformAdmin,
    auditLog,
  };
}

module.exports = {
  recoverSuperAdminAccount,
  MIN_RECOVERY_KEY_LENGTH,
};

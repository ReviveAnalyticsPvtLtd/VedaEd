const mongoose = require("mongoose");

const ADMIN_AUDIT_ACTIONS = [
  "DELETE_ADMIN",
  "DEACTIVATE_ADMIN",
  "REACTIVATE_ADMIN",
  "RECOVER_SUPERADMIN",
];

const adminAuditLogSchema = new mongoose.Schema(
  {
    action: {
      type: String,
      required: true,
      enum: ADMIN_AUDIT_ACTIONS,
    },
    actorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    actorEmail: {
      type: String,
      trim: true,
      lowercase: true,
      default: "",
    },
    actorRole: {
      type: String,
      trim: true,
      default: "",
    },
    targetId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
    },
    targetUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    targetEmail: {
      type: String,
      trim: true,
      lowercase: true,
      default: "",
    },
    targetRole: {
      type: String,
      trim: true,
      default: "",
    },
    schoolId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "School",
      default: null,
    },
    reason: {
      type: String,
      trim: true,
      default: "",
    },
    ipAddress: {
      type: String,
      trim: true,
      default: null,
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    timestamp: {
      type: Date,
      default: Date.now,
      required: true,
    },
  },
  { timestamps: true }
);

adminAuditLogSchema.index({ schoolId: 1, timestamp: -1 });
adminAuditLogSchema.index({ targetId: 1, timestamp: -1 });
adminAuditLogSchema.index({ actorId: 1, timestamp: -1 });

const AdminAuditLog = mongoose.model("AdminAuditLog", adminAuditLogSchema);

/**
 * Records an immutable audit trail entry for admin lifecycle actions.
 */
async function recordAdminAuditLog({
  action,
  actorId = null,
  actorEmail = "",
  actorRole = "",
  targetId,
  targetUserId = null,
  targetEmail = "",
  targetRole = "",
  schoolId = null,
  reason = "",
  ipAddress = null,
  metadata = {},
  timestamp = new Date(),
}) {
  const entry = await AdminAuditLog.create({
    action,
    actorId: actorId || null,
    actorEmail: actorEmail || "",
    actorRole: actorRole || "",
    targetId,
    targetUserId: targetUserId || null,
    targetEmail: targetEmail || "",
    targetRole: targetRole || "",
    schoolId: schoolId || null,
    reason: reason || "",
    ipAddress: ipAddress || null,
    metadata,
    timestamp,
  });

  console.info(
    "[ADMIN_AUDIT]",
    JSON.stringify({
      action,
      actorId: actorId ? String(actorId) : null,
      targetId: targetId ? String(targetId) : null,
      targetUserId: targetUserId ? String(targetUserId) : null,
      timestamp: entry.timestamp.toISOString(),
    })
  );

  return entry;
}

module.exports = {
  ADMIN_AUDIT_ACTIONS,
  AdminAuditLog,
  recordAdminAuditLog,
};

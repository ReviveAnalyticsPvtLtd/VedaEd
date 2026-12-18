const mongoose = require("mongoose");

const User = require("../../models/User");
const ComplianceRequirement = require("./complianceRequirementModel");
const { findActivePlatformAdmin } = require("../../utils/platformAdminAuth");

const requireComplianceAdminScope = async (req, res, next) => {
  try {
    const schoolId = req.user?.schoolId;
    if (!schoolId || !mongoose.isValidObjectId(String(schoolId))) {
      return res.status(403).json({
        success: false,
        code: "NO_SCHOOL_CONTEXT",
        message: "Your account is not linked to a school.",
      });
    }

    if (String(req.user.role || "").toLowerCase() !== "admin") {
      return next();
    }

    const user = await User.findById(req.user.userId).select("email").lean();
    if (!user?.email) {
      return res.status(403).json({
        success: false,
        code: "ADMIN_CONTEXT_MISSING",
        message: "Your admin account could not be verified.",
      });
    }

    const platformAdmin = await findActivePlatformAdmin(user.email);
    if (!platformAdmin || platformAdmin.status !== "active") {
      return res.status(403).json({
        success: false,
        code: "ADMIN_CONTEXT_MISSING",
        message: "Your admin account could not be verified.",
      });
    }

    // A missing PlatformAdmin.schoolId cannot be proven to match the user's
    // school, so it is rejected rather than guessed at.
    if (
      !platformAdmin.schoolId ||
      String(platformAdmin.schoolId) !== String(schoolId)
    ) {
      return res.status(403).json({
        success: false,
        code: "ADMIN_SCHOOL_MISMATCH",
        message: "Your admin account is not authorized for this school.",
      });
    }

    req.complianceAdmin = { platformAdminId: platformAdmin._id };
    return next();
  } catch (error) {
    console.error("Compliance admin scope error:", error);
    return res.status(500).json({
      success: false,
      message: "Internal Server Error",
    });
  }
};

const resolveSchoolId = (req, res) => {
  const schoolId = req.user?.schoolId;
  if (!schoolId || !mongoose.isValidObjectId(String(schoolId))) {
    res.status(403).json({
      success: false,
      code: "NO_SCHOOL_CONTEXT",
      message: "Your account is not linked to a school.",
    });
    return null;
  }
  return String(schoolId);
};

const findSchoolRequirement = async ({
  requirementId,
  schoolId,
  activeOnly = false,
}) => {
  const query = { _id: requirementId, schoolId };
  if (activeOnly) query.isArchived = false;
  return ComplianceRequirement.findOne(query);
};

module.exports = {
  requireComplianceAdminScope,
  resolveSchoolId,
  findSchoolRequirement,
};

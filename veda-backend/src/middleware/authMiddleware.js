const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const User = require("../models/User");
const { findActivePlatformAdmin } = require("../utils/platformAdminAuth");
const { SESSION_REPLACED_MESSAGE } = require("../utils/authTokens");

const authMiddleware = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({ message: "Authorization token missing or invalid" });
    }

    const token = authHeader.split(" ")[1];
    let decoded;
    try {
      decoded = jwt.verify(token, process.env.JWT_SECRET || "fallback_secret_key");
    } catch (jwtError) {
      if (jwtError.name === "TokenExpiredError") {
        return res.status(401).json({
          code: "TOKEN_EXPIRED",
          message: "Your session has expired. Please log in again.",
          expiredAt: jwtError.expiredAt,
        });
      }
      return res.status(401).json({
        code: "INVALID_TOKEN",
        message: "Invalid or malformed authorization token",
      });
    }

    req.user = {
      userId: decoded.userId,
      role: decoded.role ? decoded.role.toLowerCase() : decoded.role,
      refId: decoded.refId,
      sessionId: decoded.sessionId,
    };

    // Any client-supplied school identity is discarded here. The authoritative
    // school is resolved only from the authenticated account, below.
    req.schoolId = undefined;

    const user = await User.findById(req.user.userId)
      .select("status email activeSession schoolId roleId")
      .populate("roleId", "name")
      .lean();
    if (!user) {
      return res.status(401).json({ message: "User not found" });
    }
    if (user.status === "inactive") {
      return res.status(403).json({
        message: "Your account is inactive. Contact your administrator.",
      });
    }

    // Authoritative identity & tenant context read from the database user
    // document so a stale or tampered token can never spoof role or schoolId.
    if (user.roleId?.name) {
      req.user.role = String(user.roleId.name).toLowerCase();
    }
    req.user.email = user.email || null;
    req.user.schoolId = user.schoolId && mongoose.isValidObjectId(String(user.schoolId))
      ? String(user.schoolId)
      : null;

    const activeSession = user.activeSession;
    if (!activeSession?.sessionId || !decoded.sessionId || decoded.sessionId !== activeSession.sessionId) {
      return res.status(401).json({
        code: "SESSION_REPLACED",
        message: SESSION_REPLACED_MESSAGE,
      });
    }

    if (activeSession.expiresAt && new Date(activeSession.expiresAt).getTime() <= Date.now()) {
      return res.status(401).json({
        code: "SESSION_EXPIRED",
        message: "Your session has expired. Please sign in again.",
      });
    }

    if (req.user.role === "admin") {
      const platformAdmin = await findActivePlatformAdmin(user.email);
      if (!platformAdmin || platformAdmin.status !== "active") {
        return res.status(403).json({
          message: "Your admin account is not authorized. Contact your administrator.",
        });
      }
      req.user.platformPermissions = platformAdmin.permissions || [];
      req.user.platformPermissionsVersion = Number(platformAdmin.permissionsVersion || 0);
      req.user.platformPermissionsUpdatedAt = platformAdmin.permissionsUpdatedAt || null;
      req.user.platformAdminId = platformAdmin._id;
    }

    next();
  } catch (error) {
    console.error("Auth Middleware Error:", error);
    return res.status(500).json({ code: "AUTH_ERROR", message: "Internal authentication error" });
  }
};

module.exports = authMiddleware;

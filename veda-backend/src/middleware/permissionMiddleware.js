const Role = require('../models/Role');
const RolePermission = require('../models/RolePermission');
const Permission = require('../models/Permission');
const {
  checkPlatformAdminCrud,
  getSchoolModuleEntitlements,
  evaluateEffectiveModuleAccess,
} = require('../services/schoolEntitlementService');

// Maps discrete permission names used in existing routes to PlatformAdmin module+action pairs
const DISCRETE_TO_PLATFORM_MAP = {
  view_student: { module: 'students', action: 'view' },
  create_student: { module: 'students', action: 'create' },
  edit_student: { module: 'students', action: 'edit' },
  delete_student: { module: 'students', action: 'delete' },
  manage_students: { module: 'students', action: 'edit' },
  view_attendance: { module: 'sis', action: 'view' },
  mark_attendance: { module: 'sis', action: 'edit' },
  view_fees: { module: 'fees', action: 'view' },
  manage_fees: { module: 'fees', action: 'edit' },
  collect_fees: { module: 'fees', action: 'create' },
  view_transport: { module: 'transport', action: 'view' },
  manage_transport: { module: 'transport', action: 'edit' },
};

const loadEntitlementsOnce = async (req) => {
  if (!req.user?.schoolId) return null;
  if (!req._schoolEntitlements) {
    req._schoolEntitlements = await getSchoolModuleEntitlements(req.user.schoolId);
  }
  return req._schoolEntitlements;
};

const permissionMiddleware = (requiredPermission) => {
  return async (req, res, next) => {
    try {
      if (!req.user || !req.user.role) {
        return res.status(401).json({ message: 'User not authenticated' });
      }

      const normRole = String(req.user.role).toLowerCase();
      if (normRole === 'superadmin') {
        return next();
      }

      const mapped = DISCRETE_TO_PLATFORM_MAP[requiredPermission];
      if (mapped) {
        const schoolEntitlements = await loadEntitlementsOnce(req);
        // Student endpoints can be accessed by school if either students or sis is entitled
        const isEntitled =
          mapped.module === 'students'
            ? (schoolEntitlements?.students === true || schoolEntitlements?.sis === true)
            : schoolEntitlements?.[mapped.module] === true;
        if (!isEntitled) {
          return res.status(403).json({
            success: false,
            code: 'MODULE_NOT_ENTITLED',
            message: `Access denied: ${mapped.module.toUpperCase()} module is not enabled for your school.`,
          });
        }
      }

      if (normRole === 'admin' && mapped) {
        const allowed = checkPlatformAdminCrud(
          req.user.platformPermissions,
          mapped.module,
          mapped.action
        );
        if (!allowed) {
          return res.status(403).json({
            success: false,
            code: 'FORBIDDEN_MODULE_ACTION',
            message: `Forbidden: Your admin account lacks '${mapped.action}' permission for ${mapped.module}.`,
          });
        }
      }

      // Check permissions based on the role structure
      const role = await Role.findOne({ name: normRole });
      if (!role) {
        return res.status(403).json({ message: 'Role not found' });
      }

      const permission = await Permission.findOne({ name: requiredPermission });
      if (!permission) {
        return res.status(403).json({ message: `Permission '${requiredPermission}' does not exist` });
      }

      const rolePermission = await RolePermission.findOne({
        roleId: role._id,
        permissionId: permission._id
      });

      if (!rolePermission) {
        return res.status(403).json({ message: 'Forbidden: Insufficient permissions' });
      }

      next();
    } catch (error) {
      console.error('Permission Middleware Error:', error);
      res.status(500).json({ message: 'Internal Server Error' });
    }
  };
};

/**
 * Enforces Effective Access = School Module Entitlement AND Role-Level Permission.
 * Accepts either a single module key or an array.
 * Default mode is 'all' (AND-based); pass { mode: 'any' } for OR-based module alternatives.
 */
const requireModuleEntitlement = (moduleKeys, options = {}) => {
  const keys = Array.isArray(moduleKeys) ? moduleKeys : [moduleKeys];
  const mode = options?.mode === 'any' ? 'any' : 'all';
  return async (req, res, next) => {
    try {
      if (!req.user || !req.user.role) {
        return res.status(401).json({ success: false, message: 'User not authenticated' });
      }
      if (String(req.user.role).toLowerCase() === 'superadmin') {
        return next();
      }
      const schoolEntitlements = await loadEntitlementsOnce(req);
      let allowedCount = 0;
      for (const k of keys) {
        const result = await evaluateEffectiveModuleAccess(
          {
            role: req.user.role,
            schoolId: req.user.schoolId,
            platformPermissions: req.user.platformPermissions,
            schoolEntitlements,
          },
          k
        );
        if (result.allowed) {
          allowedCount += 1;
          if (mode === 'any') {
            return next();
          }
        } else if (mode === 'all') {
          return res.status(403).json({
            success: false,
            code: 'MODULE_NOT_ENTITLED',
            message: 'Access denied: This module is not enabled for your school or role.',
          });
        }
      }
      if (allowedCount > 0 && mode === 'all' && allowedCount === keys.length) {
        return next();
      }
      return res.status(403).json({
        success: false,
        code: 'MODULE_NOT_ENTITLED',
        message: 'Access denied: This module is not enabled for your school or role.',
      });
    } catch (error) {
      console.error('Module Entitlement Middleware Error:', error);
      return res.status(500).json({ success: false, message: 'Internal Server Error' });
    }
  };
};

/**
 * Enforces module CRUD permissions on Admin accounts in addition to school-level entitlement.
 * Default mode is 'all' (AND-based); pass { mode: 'any' } for OR-based alternatives.
 * Under 'any' mode, admin CRUD must hold on at least one module that is ALSO school/role entitled.
 */
const requireModulePermission = (moduleKeys, action = 'view', options = {}) => {
  const keys = Array.isArray(moduleKeys) ? moduleKeys : [moduleKeys];
  const mode = options?.mode === 'any' ? 'any' : 'all';
  return async (req, res, next) => {
    try {
      if (!req.user || !req.user.role) {
        return res.status(401).json({ success: false, message: 'User not authenticated' });
      }
      const normRole = String(req.user.role).toLowerCase();
      if (normRole === 'superadmin') {
        return next();
      }

      const schoolEntitlements = await loadEntitlementsOnce(req);
      const entitledKeys = [];
      for (const k of keys) {
        const effective = await evaluateEffectiveModuleAccess(
          {
            role: normRole,
            schoolId: req.user.schoolId,
            platformPermissions: req.user.platformPermissions,
            schoolEntitlements,
          },
          k
        );
        if (effective.allowed) {
          entitledKeys.push(k);
        }
      }

      const entitlementSatisfied =
        mode === 'any' ? entitledKeys.length > 0 : entitledKeys.length === keys.length;

      if (!entitlementSatisfied) {
        return res.status(403).json({
          success: false,
          code: 'MODULE_NOT_ENTITLED',
          message: 'Access denied: Module is not enabled for your school or role.',
        });
      }

      if (normRole === 'admin') {
        const hasCrud =
          mode === 'any'
            ? entitledKeys.some((k) => checkPlatformAdminCrud(req.user.platformPermissions, k, action))
            : keys.every((k) => checkPlatformAdminCrud(req.user.platformPermissions, k, action));
        if (!hasCrud) {
          return res.status(403).json({
            success: false,
            code: 'FORBIDDEN_MODULE_ACTION',
            message: `Forbidden: Your admin role does not have '${action}' permission for ${keys.join(mode === 'any' ? ' or ' : ' and ')}.`,
          });
        }
      }

      next();
    } catch (error) {
      console.error('Module Permission Middleware Error:', error);
      return res.status(500).json({ success: false, message: 'Internal Server Error' });
    }
  };
};

permissionMiddleware.requireModuleEntitlement = requireModuleEntitlement;
permissionMiddleware.requireModulePermission = requireModulePermission;

module.exports = permissionMiddleware;

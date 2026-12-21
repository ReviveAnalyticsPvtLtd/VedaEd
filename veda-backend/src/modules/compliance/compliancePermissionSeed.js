const Role = require("../../models/Role");
const Permission = require("../../models/Permission");
const RolePermission = require("../../models/RolePermission");
const { COMPLIANCE_PERMISSIONS } = require("./complianceConstants");

const COMPLIANCE_PERMISSION_ROLES = ["admin"];

async function seedCompliancePermissions({
  roleNames = COMPLIANCE_PERMISSION_ROLES,
} = {}) {
  const summary = {
    roles: [],
    permissions: [],
    rolePermissionsCreated: 0,
  };

  const roles = [];
  for (const name of roleNames) {
    const role = await Role.findOneAndUpdate(
      { name },
      { $setOnInsert: { name } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    roles.push(role);
    summary.roles.push(name);
  }

  for (const definition of COMPLIANCE_PERMISSIONS) {
    const permission = await Permission.findOneAndUpdate(
      { name: definition.name },
      {
        $set: { module: definition.module },
        $setOnInsert: { name: definition.name },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    summary.permissions.push(permission.name);

    for (const role of roles) {
      const result = await RolePermission.updateOne(
        { roleId: role._id, permissionId: permission._id },
        {
          $setOnInsert: {
            roleId: role._id,
            permissionId: permission._id,
          },
        },
        { upsert: true }
      );
      if (result.upsertedCount) summary.rolePermissionsCreated += 1;
    }
  }

  return summary;
}

module.exports = {
  COMPLIANCE_PERMISSION_ROLES,
  seedCompliancePermissions,
};

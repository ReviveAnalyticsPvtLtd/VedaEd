const test = require("node:test");
const assert = require("node:assert/strict");

const {
  CANONICAL_MODULES,
  ROLE_MODULE_ACCESS,
  normalizeModuleKey,
  checkPlatformAdminCrud,
  evaluateEffectiveModuleAccess,
} = require("../src/services/schoolEntitlementService");
const { permissionRowsEqual } = require("../src/utils/permissionRows");
const superadminIdentityController = require("../src/modules/superadminIdentity/superadminIdentityController");

test("Receptionist is a distinct canonical module and not aliased to admission", () => {
  assert.equal(CANONICAL_MODULES.includes("receptionist"), true);
  assert.equal(normalizeModuleKey("Receptionist"), "receptionist");
  assert.equal(normalizeModuleKey("Admission"), "admission");
  assert.equal(ROLE_MODULE_ACCESS.receptionist.has("receptionist"), true);
});

test("SuperAdmin getDefaultPermissions includes Receptionist", async () => {
  let payload;
  const res = {
    json(data) {
      payload = data;
    },
    status() {
      return this;
    },
  };

  await superadminIdentityController.getDefaultPermissions(
    { query: { adminType: "Support Admin" } },
    res
  );

  assert.equal(payload.success, true);
  const receptionistRow = payload.data.find((r) => r.module === "Receptionist");
  assert.deepEqual(receptionistRow, {
    module: "Receptionist",
    view: false,
    create: false,
    edit: false,
    delete: false,
  });
});

test("Admin with Admission view only is denied Receptionist module access", async () => {
  const result = await evaluateEffectiveModuleAccess(
    {
      role: "admin",
      schoolId: "64b000000000000000000001",
      schoolEntitlements: { admission: true, receptionist: true },
      platformPermissions: [
        { module: "Admission", view: true, create: true, edit: true, delete: false },
      ],
    },
    "receptionist"
  );

  assert.equal(result.allowed, false);
  assert.equal(result.reason, "ADMIN_PERMISSION_DENIED");
});

test("Admin granted Receptionist view permission is allowed Receptionist module access", async () => {
  const perms = [
    { module: "Admission", view: false, create: false, edit: false, delete: false },
    { module: "Receptionist", view: true, create: false, edit: false, delete: false },
  ];
  assert.equal(checkPlatformAdminCrud(perms, "receptionist", "view"), true);

  const result = await evaluateEffectiveModuleAccess(
    {
      role: "admin",
      schoolId: "64b000000000000000000001",
      schoolEntitlements: { admission: false, receptionist: true },
      platformPermissions: perms,
    },
    "receptionist"
  );

  assert.equal(result.allowed, true);
});

test("permissionRowsEqual treats missing Receptionist row and all-false Receptionist row as equal", () => {
  const legacy = [{ module: "Admission", view: true, create: false, edit: false, delete: false }];
  const withAllFalseReceptionist = [
    ...legacy,
    { module: "Receptionist", view: false, create: false, edit: false, delete: false },
  ];
  const withEnabledReceptionist = [
    ...legacy,
    { module: "Receptionist", view: true, create: false, edit: false, delete: false },
  ];

  assert.equal(permissionRowsEqual(legacy, withAllFalseReceptionist), true);
  assert.equal(permissionRowsEqual(legacy, withEnabledReceptionist), false);
});

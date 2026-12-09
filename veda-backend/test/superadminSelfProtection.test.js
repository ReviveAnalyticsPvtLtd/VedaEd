const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const mongoose = require("mongoose");
const { MongoMemoryServer } = require("mongodb-memory-server");

let mongod;
let server;
let baseUrl;

let app;
let Role;
let User;
let School;
let PlatformAdmin;
let AdminAuditLog;
let RefreshToken;
let recoverSuperAdminAccount;

async function apiJson(path, { method = "GET", token, body } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  return { status: res.status, data: json };
}

test.before(async () => {
  mongod = await MongoMemoryServer.create();
  process.env.MONGO_URI = mongod.getUri();
  process.env.JWT_SECRET = "test_superadmin_protection_secret";
  await mongoose.connect(process.env.MONGO_URI);

  app = require("../src/app");
  Role = require("../src/models/Role");
  User = require("../src/models/User");
  School = require("../src/models/School");
  PlatformAdmin = require("../src/models/PlatformAdmin");
  RefreshToken = require("../src/models/RefreshToken");
  ({ AdminAuditLog } = require("../src/modules/superadminIdentity/adminAuditLogModel"));
  ({
    recoverSuperAdminAccount,
  } = require("../src/modules/superadminIdentity/superadminRecoveryService"));

  await Role.create([{ name: "superadmin" }, { name: "admin" }]);

  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

test.after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await mongoose.disconnect();
  if (mongod) {
    await mongod.stop();
  }
});

test("Super Admin self-protection, admin lifecycle, RBAC, audit logging, and recovery", async () => {
  const superRole = await Role.findOne({ name: "superadmin" });
  const adminRole = await Role.findOne({ name: "admin" });

  // Create School and primary Super Admin (with a PlatformAdmin record, just like onboarding)
  const superUser = await User.create({
    name: "Primary SuperAdmin",
    email: "owner.super@veda.com",
    password: "password123",
    roleId: superRole._id,
    status: "active",
  });

  const school = await School.create({
    name: "Protected Academy",
    ownerUserId: superUser._id,
    workspaceId: new mongoose.Types.ObjectId(),
  });
  superUser.schoolId = school._id;
  await superUser.save();

  const superPlatformAdmin = await PlatformAdmin.create({
    userId: superUser._id,
    fullName: "Primary SuperAdmin",
    email: "owner.super@veda.com",
    employeeId: "ADM-2026-001",
    adminType: "School Admin",
    designation: "School Owner",
    school: school.name,
    schoolId: school._id,
    inviteStatus: "accepted",
    acceptedAt: new Date(),
    status: "active",
    isDraft: false,
    permissions: [{ module: "Students", view: true, create: true, edit: true, delete: false }],
  });

  // Create two regular Admin accounts in the same school
  const admin1User = await User.create({
    name: "Managed Admin One",
    email: "admin1@veda.com",
    password: "password123",
    roleId: adminRole._id,
    schoolId: school._id,
    status: "active",
  });
  const admin1PA = await PlatformAdmin.create({
    userId: admin1User._id,
    fullName: "Managed Admin One",
    email: "admin1@veda.com",
    employeeId: "ADM-2026-002",
    adminType: "Academic Admin",
    school: school.name,
    schoolId: school._id,
    inviteStatus: "accepted",
    acceptedAt: new Date(),
    status: "active",
    isDraft: false,
    permissions: [{ module: "Students", view: true, create: false, edit: false, delete: false }],
  });

  const admin2User = await User.create({
    name: "Managed Admin Two",
    email: "admin2@veda.com",
    password: "password123",
    roleId: adminRole._id,
    schoolId: school._id,
    status: "active",
  });
  const admin2PA = await PlatformAdmin.create({
    userId: admin2User._id,
    fullName: "Managed Admin Two",
    email: "admin2@veda.com",
    employeeId: "ADM-2026-003",
    adminType: "Finance Admin",
    school: school.name,
    schoolId: school._id,
    inviteStatus: "accepted",
    acceptedAt: new Date(),
    status: "active",
    isDraft: false,
    permissions: [{ module: "Fees", view: true, create: true, edit: true, delete: false }],
  });

  // Log in Super Admin and Normal Admin
  const superLogin = await apiJson("/api/auth/login", {
    method: "POST",
    body: { email: "owner.super@veda.com", password: "password123", role: "superadmin" },
  });
  assert.equal(superLogin.status, 200);
  const superToken = superLogin.data.token;

  const admin1Login = await apiJson("/api/auth/login", {
    method: "POST",
    body: { email: "admin1@veda.com", password: "password123", role: "admin" },
  });
  assert.equal(admin1Login.status, 200);
  const admin1Token = admin1Login.data.token;

  // List admins includes isSelf / isSuperAdmin flags accurately
  const listRes = await apiJson("/api/superadmin/identity/admins", { token: superToken });
  assert.equal(listRes.status, 200);
  const selfRow = listRes.data.data.find((a) => String(a._id) === String(superPlatformAdmin._id));
  const otherRow = listRes.data.data.find((a) => String(a._id) === String(admin1PA._id));
  assert.equal(selfRow.isSelf, true);
  assert.equal(selfRow.isSuperAdmin, true);
  assert.equal(otherRow.isSelf, false);
  assert.equal(otherRow.isSuperAdmin, false);

  // -------------------------------------------------------------------------
  // Scenario 1 & 8: Super Admin tries to delete their own account -> BLOCKED (403)
  // -------------------------------------------------------------------------
  const selfDeleteByPA = await apiJson(
    `/api/superadmin/identity/admins/${superPlatformAdmin._id}`,
    {
      method: "DELETE",
      token: superToken,
      body: { userId: admin1User._id, role: "admin" }, // spoofed body must be ignored
    }
  );
  assert.equal(selfDeleteByPA.status, 403);
  assert.equal(
    selfDeleteByPA.data.message,
    "You cannot delete or deactivate your own Super Admin account."
  );

  const selfDeleteByUserId = await apiJson(
    `/api/superadmin/identity/admins/${superUser._id}`,
    { method: "DELETE", token: superToken }
  );
  assert.equal(selfDeleteByUserId.status, 403);

  assert.ok(await PlatformAdmin.findById(superPlatformAdmin._id));
  assert.ok(await User.findById(superUser._id));

  // -------------------------------------------------------------------------
  // Scenario 2 & 8: Super Admin tries to deactivate their own account -> BLOCKED (403)
  // -------------------------------------------------------------------------
  const selfDeactivate = await apiJson(
    `/api/superadmin/identity/admins/${superPlatformAdmin._id}/status`,
    {
      method: "PATCH",
      token: superToken,
      body: { status: "inactive", userId: admin1User._id },
    }
  );
  assert.equal(selfDeactivate.status, 403);
  assert.equal(
    selfDeactivate.data.message,
    "You cannot delete or deactivate your own Super Admin account."
  );

  // Direct PUT /admins/:id with status: "inactive" must also be blocked
  const selfDeactivateViaPut = await apiJson(
    `/api/superadmin/identity/admins/${superPlatformAdmin._id}`,
    {
      method: "PUT",
      token: superToken,
      body: { status: "inactive" },
    }
  );
  assert.equal(selfDeactivateViaPut.status, 403);
  assert.equal(
    selfDeactivateViaPut.data.message,
    "You cannot delete or deactivate your own Super Admin account."
  );

  // Super Admin remains active and can still log in
  const superStillActive = await User.findById(superUser._id).lean();
  assert.equal(superStillActive.status, "active");

  // -------------------------------------------------------------------------
  // Scenario 6: Normal Admin attempts unauthorized account management -> BLOCKED (403)
  // -------------------------------------------------------------------------
  const adminListBlocked = await apiJson("/api/superadmin/identity/admins", {
    token: admin1Token,
  });
  assert.equal(adminListBlocked.status, 403);

  const adminDeactivateBlocked = await apiJson(
    `/api/superadmin/identity/admins/${admin2PA._id}/status`,
    { method: "PATCH", token: admin1Token, body: { status: "inactive" } }
  );
  assert.equal(adminDeactivateBlocked.status, 403);

  const adminDeleteBlocked = await apiJson(
    `/api/superadmin/identity/admins/${admin2PA._id}`,
    { method: "DELETE", token: admin1Token }
  );
  assert.equal(adminDeleteBlocked.status, 403);

  // -------------------------------------------------------------------------
  // Scenario 4: Super Admin deactivates another Admin -> ALLOWED
  // -------------------------------------------------------------------------
  const deactivateOther = await apiJson(
    `/api/superadmin/identity/admins/${admin1PA._id}/status`,
    { method: "PATCH", token: superToken, body: { status: "inactive" } }
  );
  assert.equal(deactivateOther.status, 200);
  assert.equal(deactivateOther.data.data.status, "inactive");

  const admin1AfterDeactivate = await User.findById(admin1User._id).lean();
  assert.equal(admin1AfterDeactivate.status, "inactive");

  // Deactivated admin cannot log in
  const admin1LoginBlocked = await apiJson("/api/auth/login", {
    method: "POST",
    body: { email: "admin1@veda.com", password: "password123", role: "admin" },
  });
  assert.equal(admin1LoginBlocked.status, 403);

  // Audit log recorded DEACTIVATE_ADMIN with actorId, targetId, timestamp
  const deactivateLog = await AdminAuditLog.findOne({
    action: "DEACTIVATE_ADMIN",
    targetId: admin1PA._id,
  }).lean();
  assert.ok(deactivateLog);
  assert.equal(String(deactivateLog.actorId), String(superUser._id));
  assert.ok(deactivateLog.timestamp);

  // -------------------------------------------------------------------------
  // Scenario 5: Super Admin reactivates another Admin -> ALLOWED
  // -------------------------------------------------------------------------
  const reactivateOther = await apiJson(
    `/api/superadmin/identity/admins/${admin1PA._id}/status`,
    { method: "PATCH", token: superToken, body: { status: "active" } }
  );
  assert.equal(reactivateOther.status, 200);
  assert.equal(reactivateOther.data.data.status, "active");

  const admin1Relogin = await apiJson("/api/auth/login", {
    method: "POST",
    body: { email: "admin1@veda.com", password: "password123", role: "admin" },
  });
  assert.equal(admin1Relogin.status, 200);

  const reactivateLog = await AdminAuditLog.findOne({
    action: "REACTIVATE_ADMIN",
    targetId: admin1PA._id,
  }).lean();
  assert.ok(reactivateLog);
  assert.equal(String(reactivateLog.actorId), String(superUser._id));

  // -------------------------------------------------------------------------
  // Scenario 3: Super Admin deletes another Admin -> ALLOWED
  // -------------------------------------------------------------------------
  const deleteOther = await apiJson(
    `/api/superadmin/identity/admins/${admin2PA._id}`,
    { method: "DELETE", token: superToken }
  );
  assert.equal(deleteOther.status, 200);
  assert.equal(await PlatformAdmin.findById(admin2PA._id), null);
  assert.equal(await User.findById(admin2User._id), null);
  assert.equal(await RefreshToken.countDocuments({ userId: admin2User._id }), 0);

  const deleteLog = await AdminAuditLog.findOne({
    action: "DELETE_ADMIN",
    targetId: admin2PA._id,
  }).lean();
  assert.ok(deleteLog);
  assert.equal(String(deleteLog.actorId), String(superUser._id));
  assert.equal(deleteLog.targetEmail, "admin2@veda.com");

  // -------------------------------------------------------------------------
  // Last active Super Admin protection: even another Super Admin cannot delete/deactivate the last active Super Admin
  // -------------------------------------------------------------------------
  const peerSuperUser = await User.create({
    name: "Peer SuperAdmin",
    email: "peer.super@veda.com",
    password: "password123",
    roleId: superRole._id,
    schoolId: school._id,
    status: "inactive", // inactive peer cannot act, used later for recovery test
  });
  const peerSuperPA = await PlatformAdmin.create({
    userId: peerSuperUser._id,
    fullName: "Peer SuperAdmin",
    email: "peer.super@veda.com",
    employeeId: "ADM-2026-004",
    adminType: "School Admin",
    school: school.name,
    schoolId: school._id,
    inviteStatus: "accepted",
    acceptedAt: new Date(),
    status: "inactive",
    isDraft: false,
    permissions: [{ module: "Students", view: true, create: true, edit: true, delete: false }],
  });

  // Scenario 7: Deactivated Super Admin recovery -> Works ONLY through authorized recovery
  // 1) Deactivated Super Admin cannot log in
  const inactivePeerLogin = await apiJson("/api/auth/login", {
    method: "POST",
    body: { email: "peer.super@veda.com", password: "password123", role: "superadmin" },
  });
  assert.equal(inactivePeerLogin.status, 403);

  // 2) Unauthenticated HTTP recovery is blocked (401)
  const unauthRecover = await apiJson(
    `/api/superadmin/identity/admins/${peerSuperPA._id}/recover`,
    { method: "POST", body: { reason: "bypass attempt" } }
  );
  assert.equal(unauthRecover.status, 401);

  // 3) Normal Admin HTTP recovery is blocked (403)
  const adminRecoverBlocked = await apiJson(
    `/api/superadmin/identity/admins/${peerSuperPA._id}/recover`,
    { method: "POST", token: admin1Relogin.data.token, body: { reason: "admin attempt" } }
  );
  assert.equal(adminRecoverBlocked.status, 403);

  // 4) Unauthorized service recovery (invalid/missing key, non-superadmin actor) is rejected
  await assert.rejects(
    recoverSuperAdminAccount({
      email: "peer.super@veda.com",
      recoveryKey: "wrong-key",
      reason: "bad key",
    }),
    (err) => err.statusCode === 403
  );
  await assert.rejects(
    recoverSuperAdminAccount({
      email: "peer.super@veda.com",
      actorUserId: admin1User._id,
      reason: "normal admin actor",
    }),
    (err) => err.statusCode === 403
  );

  // 5) Authorized recovery via active Super Admin endpoint restores account in-place
  const peerIdentityBefore = peerSuperUser._id;
  const authRecover = await apiJson(
    `/api/superadmin/identity/admins/${peerSuperPA._id}/recover`,
    {
      method: "POST",
      token: superToken,
      body: { reason: "Peer superadmin authorized recovery" },
    }
  );
  assert.equal(authRecover.status, 200);
  assert.equal(authRecover.data.data.status, "active");

  const recoveredPeer = await User.findById(peerSuperUser._id).lean();
  assert.equal(String(recoveredPeer._id), String(peerIdentityBefore));
  assert.equal(recoveredPeer.status, "active");
  assert.equal(String(recoveredPeer.schoolId), String(school._id));

  // Recovered Super Admin can now log in
  const peerRelogin = await apiJson("/api/auth/login", {
    method: "POST",
    body: { email: "peer.super@veda.com", password: "password123", role: "superadmin" },
  });
  assert.equal(peerRelogin.status, 200);

  // Verify operator recovery key path works for sole deactivated Super Admin and preserves permissions/identity
  await User.updateOne({ _id: superUser._id }, { $set: { status: "inactive" } });
  await User.updateOne({ _id: peerSuperUser._id }, { $set: { status: "inactive" } });
  await PlatformAdmin.updateOne({ _id: superPlatformAdmin._id }, { $set: { status: "inactive" } });

  process.env.SUPERADMIN_RECOVERY_KEY = "test-operator-recovery-key-2026";
  try {
    const opResult = await recoverSuperAdminAccount({
      email: "owner.super@veda.com",
      recoveryKey: "test-operator-recovery-key-2026",
      reason: "Sole Super Admin operator recovery",
    });
    assert.equal(String(opResult.user._id), String(superUser._id));
    assert.equal(opResult.user.status, "active");
    assert.equal(opResult.platformAdmin.status, "active");
    assert.equal(opResult.platformAdmin.permissions.length, 1);
    assert.equal(opResult.auditLog.action, "RECOVER_SUPERADMIN");
  } finally {
    delete process.env.SUPERADMIN_RECOVERY_KEY;
  }

  // Now superUser is the ONLY active Super Admin in school -> peerSuperUser (inactive) cannot log in,
  // and let's verify audit logs endpoint returns all 4 audit actions
  const auditRes = await apiJson("/api/superadmin/identity/audit-logs", {
    token: superToken,
  });
  assert.equal(auditRes.status, 200);
  const actions = new Set(auditRes.data.data.map((l) => l.action));
  assert.ok(actions.has("DEACTIVATE_ADMIN"));
  assert.ok(actions.has("REACTIVATE_ADMIN"));
  assert.ok(actions.has("DELETE_ADMIN"));
  assert.ok(actions.has("RECOVER_SUPERADMIN"));

  // -------------------------------------------------------------------------
  // Last active Super Admin safeguard: deleting or deactivating the sole active
  // Super Admin of a school is always blocked with HTTP 403.
  // -------------------------------------------------------------------------
  const identityController = require("../src/modules/superadminIdentity/superadminIdentityController");
  const invokeController = (fn, req) =>
    new Promise((resolve) => {
      const res = {
        statusCode: 200,
        status(code) {
          this.statusCode = code;
          return this;
        },
        json(payload) {
          resolve({ status: this.statusCode, data: payload });
          return this;
        },
      };
      fn(req, res);
    });

  const lastSuperDeleteRes = await invokeController(identityController.deleteAdmin, {
    params: { id: String(superPlatformAdmin._id) },
    user: {
      userId: new mongoose.Types.ObjectId().toString(),
      role: "superadmin",
      schoolId: String(school._id),
      email: "external.operator@veda.com",
    },
    headers: {},
  });
  assert.equal(lastSuperDeleteRes.status, 403);
  assert.equal(
    lastSuperDeleteRes.data.message,
    "Cannot delete or deactivate the last active Super Admin account."
  );

  const lastSuperDeactivateRes = await invokeController(identityController.updateStatus, {
    params: { id: String(superPlatformAdmin._id) },
    body: { status: "inactive" },
    user: {
      userId: new mongoose.Types.ObjectId().toString(),
      role: "superadmin",
      schoolId: String(school._id),
      email: "external.operator@veda.com",
    },
    headers: {},
  });
  assert.equal(lastSuperDeactivateRes.status, 403);
  assert.equal(
    lastSuperDeactivateRes.data.message,
    "Cannot delete or deactivate the last active Super Admin account."
  );
});

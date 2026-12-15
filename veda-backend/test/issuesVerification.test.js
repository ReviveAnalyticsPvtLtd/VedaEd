const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const mongoose = require("mongoose");
const { MongoMemoryServer } = require("mongodb-memory-server");

let mongod;
let server;
let baseUrl;

// Models & app loaded after MongoMemoryServer connects so module-load seeds work safely
let app;
let Role;
let Permission;
let RolePermission;
let User;
let School;
let PlatformAdmin;
let Staff;
let Student;
let Parent;
let ClassModel;
let Section;
let AdmissionApplication;
let Complaint;
let Notice;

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

async function seedBaseRolesAndPermissions() {
  const roleNames = [
    "superadmin",
    "admin",
    "teacher",
    "parent",
    "staff",
    "student",
    "hr",
    "receptionist",
    "admission",
  ];
  const roles = {};
  for (const name of roleNames) {
    roles[name] = await Role.create({ name });
  }

  const permNames = [
    { name: "view_dashboard", module: "Dashboard" },
    { name: "manage_students", module: "Student" },
    { name: "view_student", module: "Student" },
    { name: "create_student", module: "Student" },
    { name: "edit_student", module: "Student" },
    { name: "delete_student", module: "Student" },
    { name: "mark_attendance", module: "Attendance" },
    { name: "view_attendance", module: "Attendance" },
    { name: "manage_fees", module: "Fees" },
    { name: "view_fees", module: "Fees" },
    { name: "collect_fees", module: "Fees" },
    { name: "manage_transport", module: "Transport" },
    { name: "view_transport", module: "Transport" },
    { name: "manage_staff", module: "Staff" },
    { name: "view_staff", module: "Staff" },
  ];

  const perms = {};
  for (const p of permNames) {
    perms[p.name] = await Permission.create(p);
  }

  const roleMap = {
    superadmin: permNames.map((p) => p.name),
    admin: permNames.map((p) => p.name),
    teacher: ["view_dashboard", "view_student", "edit_student", "mark_attendance", "view_attendance"],
    parent: ["view_dashboard", "view_student", "view_fees", "view_transport", "view_attendance"],
    student: ["view_dashboard", "view_student", "view_attendance", "view_transport"],
    staff: ["view_dashboard", "view_student", "manage_transport", "view_transport", "view_attendance"],
  };

  for (const [rName, list] of Object.entries(roleMap)) {
    for (const pName of list) {
      await RolePermission.create({
        roleId: roles[rName]._id,
        permissionId: perms[pName]._id,
      });
    }
  }

  return { roles };
}

test.before(async () => {
  mongod = await MongoMemoryServer.create();
  process.env.MONGO_URI = mongod.getUri();
  process.env.JWT_SECRET = "test_jwt_secret_key_for_verification";
  await mongoose.connect(process.env.MONGO_URI);

  app = require("../src/app");
  Role = require("../src/models/Role");
  Permission = require("../src/models/Permission");
  RolePermission = require("../src/models/RolePermission");
  User = require("../src/models/User");
  School = require("../src/models/School");
  PlatformAdmin = require("../src/models/PlatformAdmin");
  Staff = require("../src/modules/staff/staffModels");
  Student = require("../src/modules/student/studentModels");
  Parent = require("../src/modules/parents/parentModel");
  ClassModel = require("../src/modules/class/classSchema");
  Section = require("../src/modules/section/sectionSchema");
  AdmissionApplication = require("../src/modules/admission/admissionApplicationModel");
  Complaint = require("../src/modules/communication/complaintModel");
  Notice = require("../src/modules/communication/noticeModel");

  await seedBaseRolesAndPermissions();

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

test("Resolves Issues 02, 03, 05, 06, 07, and 08 end-to-end across schools and roles", async () => {
  const adminRole = await Role.findOne({ name: "admin" });
  const superRole = await Role.findOne({ name: "superadmin" });

  // SuperAdmin account
  const superUser = await User.create({
    name: "Platform SuperAdmin",
    email: "superadmin@veda.com",
    password: "password123",
    roleId: superRole._id,
    status: "active",
  });

  // Create School A (SIS-only school) and School B (Full SIS + Calendar + Communication school)
  const schoolA = await School.create({
    name: "Alpha SIS Only Academy",
    ownerUserId: superUser._id,
    workspaceId: new mongoose.Types.ObjectId(),
  });
  const schoolB = await School.create({
    name: "Beta Full Suite School",
    ownerUserId: superUser._id,
    workspaceId: new mongoose.Types.ObjectId(),
  });

  // Classes & sections for both schools
  const secA = await Section.create({ name: "A", schoolId: schoolA._id });
  const clsA = await ClassModel.create({
    name: "Grade 5",
    sections: [secA._id],
    capacity: 30,
    schoolId: schoolA._id,
  });

  const secB = await Section.create({ name: "A", schoolId: schoolB._id });
  const clsB = await ClassModel.create({
    name: "Grade 6",
    sections: [secB._id],
    capacity: 30,
    schoolId: schoolB._id,
  });

  // -------------------------------------------------------------------------
  // ISSUE 02: AdmissionApplication isolation — 3 paid admission records in School A must NEVER appear in fresh School B
  // -------------------------------------------------------------------------
  for (let i = 1; i <= 3; i++) {
    await AdmissionApplication.create({
      applicationId: `ADM-2026-00${i}`,
      schoolId: schoolA._id,
      personalInfo: {
        name: `Alpha Applicant ${i}`,
        stdId: `STD-ADM-00${i}`,
        classApplied: "Grade 5",
        fees: "Paid",
      },
      applicationStatus: "Approved",
    });
  }

  // School A Admin: View-only Students (create: false, edit: false, delete: false) & SIS view+create=true (to test Issue 03 + Issue 05 SIS-only)
  const adminAUser = await User.create({
    name: "Alpha Admin",
    email: "admin.alpha@veda.com",
    password: "password123",
    roleId: adminRole._id,
    schoolId: schoolA._id,
    status: "active",
  });
  await PlatformAdmin.create({
    userId: adminAUser._id,
    fullName: "Alpha Admin",
    email: "admin.alpha@veda.com",
    adminType: "School Admin",
    schoolId: schoolA._id,
    status: "active",
    isDraft: false,
    inviteStatus: "accepted",
    permissions: [
      { module: "Students", view: true, create: false, edit: false, delete: false },
      { module: "SIS", view: true, create: true, edit: true, delete: false },
      { module: "Calendar", view: false, create: false, edit: false, delete: false },
      { module: "Communication", view: false, create: false, edit: false, delete: false },
      { module: "Fees", view: false, create: false, edit: false, delete: false },
      { module: "Exams", view: false, create: false, edit: false, delete: false },
      { module: "Gradebook", view: false, create: false, edit: false, delete: false },
      { module: "HR", view: false, create: false, edit: false, delete: false },
      { module: "Transport", view: false, create: false, edit: false, delete: false },
      { module: "Admission", view: false, create: false, edit: false, delete: false },
    ],
  });

  // School B Admin: Full SIS + Students + Calendar + Communication permissions
  const adminBUser = await User.create({
    name: "Beta Admin",
    email: "admin.beta@veda.com",
    password: "password123",
    roleId: adminRole._id,
    schoolId: schoolB._id,
    status: "active",
  });
  await PlatformAdmin.create({
    userId: adminBUser._id,
    fullName: "Beta Admin",
    email: "admin.beta@veda.com",
    adminType: "School Admin",
    schoolId: schoolB._id,
    status: "active",
    isDraft: false,
    inviteStatus: "accepted",
    permissions: [
      { module: "Students", view: true, create: true, edit: true, delete: true },
      { module: "SIS", view: true, create: true, edit: true, delete: true },
      { module: "Calendar", view: true, create: true, edit: true, delete: true },
      { module: "Communication", view: true, create: true, edit: true, delete: true },
      { module: "Fees", view: true, create: true, edit: true, delete: true },
      { module: "Exams", view: true, create: true, edit: true, delete: true },
      { module: "Gradebook", view: true, create: true, edit: true, delete: true },
      { module: "HR", view: true, create: true, edit: true, delete: true },
      { module: "Transport", view: true, create: true, edit: true, delete: true },
      { module: "Admission", view: true, create: true, edit: true, delete: true },
    ],
  });

  const adminALogin = await apiJson("/api/auth/login", {
    method: "POST",
    body: { email: "admin.alpha@veda.com", password: "password123", role: "admin" },
  });
  assert.equal(adminALogin.status, 200);
  const tokenAdminA = adminALogin.data.token;

  const adminBLogin = await apiJson("/api/auth/login", {
    method: "POST",
    body: { email: "admin.beta@veda.com", password: "password123", role: "admin" },
  });
  assert.equal(adminBLogin.status, 200);
  const tokenAdminB = adminBLogin.data.token;

  // Fresh School B has ZERO students/admissions (none of School A's 3 admission records leak into School B!)
  const listSchoolBStudents = await apiJson("/api/students", { token: tokenAdminB });
  assert.equal(listSchoolBStudents.status, 200);
  assert.equal(listSchoolBStudents.data.students.length, 0);

  // School A sees its own 3 admission applications cleanly
  const listSchoolAStudents = await apiJson("/api/students", { token: tokenAdminA });
  assert.equal(listSchoolAStudents.status, 200);
  assert.equal(listSchoolAStudents.data.students.length, 3);

  // -------------------------------------------------------------------------
  // ISSUE 03: Admin CRUD Permission Enforcement on Backend APIs
  // -------------------------------------------------------------------------
  // Alpha Admin has Students.create = false -> POST /api/students must return 403!
  const blockedStudentCreate = await apiJson("/api/students", {
    method: "POST",
    token: tokenAdminA,
    body: {
      personalInfo: {
        name: "Unauthorized Student",
        class: clsA._id.toString(),
        section: secA._id.toString(),
        password: "password123",
      },
    },
  });
  assert.equal(blockedStudentCreate.status, 403);

  // Alpha Admin has SIS.delete = false -> DELETE /api/classes/:id must return 403!
  const blockedClassDelete = await apiJson(`/api/classes/${clsA._id}`, {
    method: "DELETE",
    token: tokenAdminA,
  });
  assert.equal(blockedClassDelete.status, 403);

  // Alpha Admin has SIS.create = true -> POST /api/sections succeeds (201)
  const allowedSectionCreate = await apiJson("/api/sections", {
    method: "POST",
    token: tokenAdminA,
    body: { name: "B" },
  });
  assert.equal(allowedSectionCreate.status, 201);

  // -------------------------------------------------------------------------
  // ISSUE 06: Duplicate Email Rejection + No Partial Records + Consistent Role Auth
  // -------------------------------------------------------------------------
  const dupStaffRes = await apiJson("/api/staff", {
    method: "POST",
    token: tokenAdminA,
    body: {
      personalInfo: {
        name: "Duplicate Email Teacher",
        email: "  SuperAdmin@veda.com ",
        role: "Teacher",
        department: "Science",
        password: "password123",
      },
    },
  });
  assert.equal(dupStaffRes.status, 409);
  const partialStaffCount = await Staff.countDocuments({
    schoolId: schoolA._id,
    "personalInfo.name": "Duplicate Email Teacher",
  });
  assert.equal(partialStaffCount, 0, "No partial Staff record should remain after duplicate email rejection");

  const dupParentRes = await apiJson("/api/parents", {
    method: "POST",
    token: tokenAdminB,
    body: {
      name: "Duplicate Email Parent",
      email: "SUPERADMIN@veda.com",
      phone: "9999999999",
      password: "password123",
    },
  });
  assert.equal(dupParentRes.status, 409);
  assert.equal(await Parent.countDocuments({ schoolId: schoolB._id }), 0);

  const dupStudentRes = await apiJson("/api/students", {
    method: "POST",
    token: tokenAdminB,
    body: {
      personalInfo: {
        name: "Duplicate Email Student",
        class: clsB._id.toString(),
        section: secB._id.toString(),
        password: "password123",
        contactDetails: { email: "admin.alpha@veda.com" },
      },
    },
  });
  assert.equal(dupStudentRes.status, 409);
  assert.equal(await Student.countDocuments({ schoolId: schoolB._id }), 0);

  // Create legitimate Teacher & Student in School A (SIS-only school) via direct Staff/Student APIs
  // First create School A teacher via Staff API (SIS.create = true)
  const createTeacherARes = await apiJson("/api/staff", {
    method: "POST",
    token: tokenAdminA,
    body: {
      personalInfo: {
        name: "Alpha Teacher",
        email: "teacher.alpha@veda.com",
        role: "Teacher",
        department: "Math",
        password: "password123",
      },
    },
  });
  assert.equal(createTeacherARes.status, 201);

  // Create School A student (via SuperAdmin or Student model + User, since Admin A has create: false)
  const superLogin = await apiJson("/api/auth/login", {
    method: "POST",
    body: { email: "  SuperAdmin@VEDA.com ", password: "password123", role: "superadmin" },
  });
  assert.equal(superLogin.status, 200);
  // Role mismatch check (issue 06): logging in as teacher with superadmin email fails cleanly with 401
  const roleMismatch = await apiJson("/api/auth/login", {
    method: "POST",
    body: { email: "superadmin@veda.com", password: "password123", role: "teacher" },
  });
  assert.equal(roleMismatch.status, 401);

  const studentRoleDoc = await Role.findOne({ name: "student" });
  const studentADoc = await Student.create({
    schoolId: schoolA._id,
    personalInfo: {
      name: "Alpha Student",
      stdId: "STD-A-101",
      username: "alpha.student",
      class: clsA._id,
      section: secA._id,
      rollNo: 1,
      password: "password123",
      contactDetails: { email: "student.alpha@veda.com" },
    },
  });
  await User.create({
    name: "Alpha Student",
    email: "student.alpha@veda.com",
    password: "password123",
    roleId: studentRoleDoc._id,
    refId: studentADoc._id,
    schoolId: schoolA._id,
    status: "active",
  });

  // -------------------------------------------------------------------------
  // ISSUE 05: School-Level Entitlements Inherited Across Roles
  // -------------------------------------------------------------------------
  const studentALogin = await apiJson("/api/auth/login", {
    method: "POST",
    body: { email: "student.alpha@veda.com", password: "password123", role: "student" },
  });
  assert.equal(studentALogin.status, 200);
  assert.equal(studentALogin.data.schoolEntitlements.sis, true);
  assert.equal(studentALogin.data.schoolEntitlements.calendar, false);
  assert.equal(studentALogin.data.schoolEntitlements.communication, false);

  const teacherALogin = await apiJson("/api/auth/login", {
    method: "POST",
    body: { email: "teacher.alpha@veda.com", password: "password123", role: "teacher" },
  });
  assert.equal(teacherALogin.status, 200);
  assert.equal(teacherALogin.data.schoolEntitlements.sis, true);
  assert.equal(teacherALogin.data.schoolEntitlements.calendar, false);
  assert.equal(teacherALogin.data.schoolEntitlements.communication, false);

  // SIS-only School A Student & Teacher CAN access SIS, CANNOT access Calendar or Communication
  const studentASis = await apiJson(`/api/students/${studentADoc._id}`, {
    token: studentALogin.data.token,
  });
  assert.equal(studentASis.status, 200);

  const studentACalendar = await apiJson("/api/calendar/events", {
    token: studentALogin.data.token,
  });
  assert.equal(studentACalendar.status, 403);
  assert.equal(studentACalendar.data.code, "MODULE_NOT_ENTITLED");

  const studentAComm = await apiJson(
    `/api/communication/notices/published/${studentADoc._id}/Student`,
    { token: studentALogin.data.token }
  );
  assert.equal(studentAComm.status, 403);
  assert.equal(studentAComm.data.code, "MODULE_NOT_ENTITLED");

  const teacherAComm = await apiJson("/api/communication/notices", {
    token: teacherALogin.data.token,
  });
  assert.equal(teacherAComm.status, 403);
  assert.equal(teacherAComm.data.code, "MODULE_NOT_ENTITLED");

  // -------------------------------------------------------------------------
  // School B: Create Teacher 1, Teacher 2, and Student B (with SIS + Calendar + Communication enabled)
  // -------------------------------------------------------------------------
  const t1Res = await apiJson("/api/staff", {
    method: "POST",
    token: tokenAdminB,
    body: {
      personalInfo: {
        name: "Priya Teacher",
        email: "priya.beta@veda.com",
        role: "Teacher",
        department: "English",
        password: "password123",
      },
    },
  });
  assert.equal(t1Res.status, 201);
  const teacher1 = t1Res.data.staff;

  const t2Res = await apiJson("/api/staff", {
    method: "POST",
    token: tokenAdminB,
    body: {
      personalInfo: {
        name: "Rohan Teacher",
        email: "rohan.beta@veda.com",
        role: "Teacher",
        department: "History",
        password: "password123",
      },
    },
  });
  assert.equal(t2Res.status, 201);
  const teacher2 = t2Res.data.staff;

  const sBRes = await apiJson("/api/students", {
    method: "POST",
    token: tokenAdminB,
    body: {
      personalInfo: {
        name: "Beta Student",
        class: clsB._id.toString(),
        section: secB._id.toString(),
        password: "password123",
        contactDetails: { email: "student.beta@veda.com" },
      },
    },
  });
  assert.equal(sBRes.status, 201);
  const studentB = sBRes.data.student;

  // Verify School B Student CAN access Calendar & Communication while School A remains blocked
  const studentBLogin = await apiJson("/api/auth/login", {
    method: "POST",
    body: { email: "student.beta@veda.com", password: "password123", role: "student" },
  });
  assert.equal(studentBLogin.status, 200);
  assert.equal(studentBLogin.data.schoolEntitlements.calendar, true);
  assert.equal(studentBLogin.data.schoolEntitlements.communication, true);

  const studentBCalendar = await apiJson("/api/calendar/events", {
    token: studentBLogin.data.token,
  });
  assert.equal(studentBCalendar.status, 200);

  const teacher1Login = await apiJson("/api/auth/login", {
    method: "POST",
    body: { email: "priya.beta@veda.com", password: "password123", role: "teacher" },
  });
  const teacher2Login = await apiJson("/api/auth/login", {
    method: "POST",
    body: { email: "rohan.beta@veda.com", password: "password123", role: "teacher" },
  });
  assert.equal(teacher1Login.status, 200);
  assert.equal(teacher2Login.status, 200);

  // -------------------------------------------------------------------------
  // ISSUE 07: Student Complaint Visible to Assigned/Targeted Teacher, Hidden from Unrelated Teacher
  // -------------------------------------------------------------------------
  const createComplaintRes = await apiJson("/api/communication/complaints", {
    method: "POST",
    token: studentBLogin.data.token,
    body: {
      subject: "Projector broken in Room 6A",
      description: "Unable to view slides in morning lecture.",
      category: "facility",
      sendTo: ["Teacher"],
      targetUser: teacher1._id,
      targetUserModel: "Teacher",
    },
  });
  assert.equal(createComplaintRes.status, 201);
  const complaintId = createComplaintRes.data.data._id;

  // Teacher 1 sees the complaint in their inbox with student complainant details
  const t1Inbox = await apiJson("/api/communication/complaints?inbox=true&limit=100", {
    token: teacher1Login.data.token,
  });
  assert.equal(t1Inbox.status, 200);
  assert.equal(t1Inbox.data.data.length, 1);
  assert.equal(t1Inbox.data.data[0]._id, complaintId);
  assert.equal(t1Inbox.data.data[0].complainant.personalInfo.name, "Beta Student");

  // Teacher 2 (unrelated) sees ZERO complaints and cannot read direct ID or query Teacher 1's ID
  const t2Inbox = await apiJson("/api/communication/complaints?inbox=true&limit=100", {
    token: teacher2Login.data.token,
  });
  assert.equal(t2Inbox.status, 200);
  assert.equal(t2Inbox.data.data.length, 0);

  const t2DirectRead = await apiJson(`/api/communication/complaints/${complaintId}`, {
    token: teacher2Login.data.token,
  });
  assert.equal(t2DirectRead.status, 403);

  const t2SpyRead = await apiJson(
    `/api/communication/complaints?targetUser=${teacher1._id}`,
    { token: teacher2Login.data.token }
  );
  assert.equal(t2SpyRead.status, 403);

  // -------------------------------------------------------------------------
  // ISSUE 08: Notice Sender Attribution (Teacher vs Admin, rejects spoofing)
  // -------------------------------------------------------------------------
  const teacherNoticeRes = await apiJson("/api/communication/notices", {
    method: "POST",
    token: teacher1Login.data.token,
    body: {
      title: "English Quiz Tomorrow",
      content: "Bring your literature workbook.",
      targetAudience: "students",
      tags: ["Student"],
      authorModel: "Admin", // Attempted spoofing must be ignored
    },
  });
  assert.equal(teacherNoticeRes.status, 201);
  const tNoticeId = teacherNoticeRes.data.data._id;

  await apiJson(`/api/communication/notices/${tNoticeId}/publish`, {
    method: "PUT",
    token: teacher1Login.data.token,
  });

  const adminNoticeRes = await apiJson("/api/communication/notices", {
    method: "POST",
    token: tokenAdminB,
    body: {
      title: "School Assembly Schedule",
      content: "Assembly starts at 8:15 AM.",
      targetAudience: "all",
    },
  });
  assert.equal(adminNoticeRes.status, 201);
  await apiJson(`/api/communication/notices/${adminNoticeRes.data.data._id}/publish`, {
    method: "PUT",
    token: tokenAdminB,
  });

  const studentBNotices = await apiJson(
    `/api/communication/notices/published/${studentB._id}/Student`,
    { token: studentBLogin.data.token }
  );
  assert.equal(studentBNotices.status, 200);
  const tNotice = studentBNotices.data.data.find((n) => n._id === tNoticeId);
  const aNotice = studentBNotices.data.data.find(
    (n) => n._id === adminNoticeRes.data.data._id
  );
  assert.ok(tNotice, "Teacher notice must appear to targeted student");
  assert.equal(tNotice.authorModel, "Staff");
  assert.equal(tNotice.senderRole, "Teacher");
  assert.equal(tNotice.senderName, "Priya Teacher");
  assert.equal(tNotice.authorName, "Priya Teacher (Teacher)");

  assert.ok(aNotice, "Admin notice must appear to student");
  assert.equal(aNotice.authorModel, "Admin");
  assert.equal(aNotice.senderRole, "Admin");
  assert.equal(aNotice.senderName, "Beta Admin");

  // -------------------------------------------------------------------------
  // AUDIT REGRESSION 1: Same-email update (findExistingUserForEmail ObjectId fix)
  // -------------------------------------------------------------------------
  // Updating an existing staff member with their SAME email must return 200, not 409
  const sameEmailStaffUpdate = await apiJson(`/api/staff/${teacher1._id}`, {
    method: "PUT",
    token: tokenAdminB,
    body: {
      personalInfo: {
        name: "Priya Teacher Updated",
        email: "  PRIYA.BETA@veda.com ",
        role: "Teacher",
        department: "English",
      },
    },
  });
  assert.equal(sameEmailStaffUpdate.status, 200);

  // Updating staff email to ANOTHER user's email must still return 409
  const crossEmailStaffUpdate = await apiJson(`/api/staff/${teacher1._id}`, {
    method: "PUT",
    token: tokenAdminB,
    body: {
      personalInfo: {
        name: "Priya Teacher",
        email: "rohan.beta@veda.com",
      },
    },
  });
  assert.equal(crossEmailStaffUpdate.status, 409);

  // Same-email Student update must succeed (200)
  const sameEmailStudentUpdate = await apiJson(`/api/students/${studentB._id}`, {
    method: "PUT",
    token: tokenAdminB,
    body: {
      personalInfo: {
        name: "Beta Student Updated",
        contactDetails: { email: "student.beta@veda.com" },
      },
    },
  });
  assert.equal(sameEmailStudentUpdate.status, 200);

  // Create a parent in School B, update with SAME email -> 200, cross email -> 409
  const createParentBRes = await apiJson("/api/parents", {
    method: "POST",
    token: tokenAdminB,
    body: {
      name: "Beta Parent",
      email: "parent.beta@veda.com",
      phone: "9876543210",
      password: "password123",
    },
  });
  assert.equal(createParentBRes.status, 201);
  const parentBId = createParentBRes.data.parent._id;

  const sameEmailParentUpdate = await apiJson(`/api/parents/${parentBId}`, {
    method: "PUT",
    token: tokenAdminB,
    body: { name: "Beta Parent Renamed", email: "PARENT.BETA@veda.com" },
  });
  assert.equal(sameEmailParentUpdate.status, 200);

  // Same-email User Settings profile update -> 200
  const sameEmailProfileUpdate = await apiJson("/api/user-settings/profile", {
    method: "PUT",
    token: tokenAdminB,
    body: { name: "Beta Admin Renamed", email: "admin.beta@veda.com" },
  });
  assert.equal(sameEmailProfileUpdate.status, 200);

  // -------------------------------------------------------------------------
  // AUDIT REGRESSION 2: Permission Middleware Fail-Closed, RolePermission Non-Bypass, AND/OR Modes
  // -------------------------------------------------------------------------
  const permissionMiddleware = require("../src/middleware/permissionMiddleware");
  const { requireModuleEntitlement, requireModulePermission } = permissionMiddleware;

  const runMw = (mw, req) =>
    new Promise((resolve) => {
      const res = {
        statusCode: 200,
        body: null,
        status(code) {
          this.statusCode = code;
          return this;
        },
        json(payload) {
          this.body = payload;
          resolve({ nextCalled: false, status: this.statusCode, body: payload });
          return this;
        },
      };
      mw(req, res, () => resolve({ nextCalled: true, status: 200 }));
    });

  // Missing schoolId fails closed on discrete permission
  const noSchoolRes = await runMw(permissionMiddleware("view_student"), {
    user: { role: "teacher", permissions: ["view_student"] },
  });
  assert.equal(noSchoolRes.nextCalled, false);
  assert.equal(noSchoolRes.status, 403);
  assert.equal(noSchoolRes.body.code, "MODULE_NOT_ENTITLED");

  // Default array mode is AND ('all'): SIS-only school denied on ['sis', 'calendar']
  const andDenied = await runMw(requireModuleEntitlement(["sis", "calendar"]), {
    user: {
      role: "teacher",
      schoolId: schoolA._id,
    },
  });
  assert.equal(andDenied.nextCalled, false);
  assert.equal(andDenied.status, 403);

  // Explicit { mode: 'any' } grants when at least one module is entitled
  const anyAllowed = await runMw(requireModuleEntitlement(["sis", "calendar"], { mode: "any" }), {
    user: {
      role: "teacher",
      schoolId: schoolA._id,
    },
  });
  assert.equal(anyAllowed.nextCalled, true);

  // Cross-module OR bypass prevention: Admin A has SIS.create=false & HR.create=true,
  // but School A only enables SIS (NOT HR). ['sis', 'hr'] create MUST be 403!
  const crossModuleBypassBlocked = await runMw(
    requireModulePermission(["sis", "hr"], "create", { mode: "any" }),
    {
      user: {
        role: "admin",
        schoolId: schoolA._id,
        platformPermissions: [
          { module: "SIS", view: true, create: false, edit: false, delete: false },
          { module: "HR", view: true, create: true, edit: true, delete: true },
        ],
      },
    }
  );
  assert.equal(crossModuleBypassBlocked.nextCalled, false);
  assert.equal(crossModuleBypassBlocked.status, 403);

  // Admin PlatformPermission does NOT bypass RolePermission DB check
  const adminRoleDoc = await Role.findOne({ name: "admin" });
  const createStudentPerm = await Permission.findOne({ name: "create_student" });
  await RolePermission.deleteOne({ roleId: adminRoleDoc._id, permissionId: createStudentPerm._id });
  const rolePermEnforced = await runMw(permissionMiddleware("create_student"), {
    user: {
      role: "admin",
      schoolId: schoolB._id,
      platformPermissions: [{ module: "Students", view: true, create: true, edit: true, delete: true }],
    },
  });
  assert.equal(rolePermEnforced.nextCalled, false);
  assert.equal(rolePermEnforced.status, 403);
  await RolePermission.create({ roleId: adminRoleDoc._id, permissionId: createStudentPerm._id });

  // -------------------------------------------------------------------------
  // AUDIT REGRESSION 3: SIS-Only School Cannot Access Exams/Gradebook; Intended Transport Action
  // -------------------------------------------------------------------------
  const teacherAExams = await apiJson("/api/exam-timetables", { token: teacherALogin.data.token });
  assert.equal(teacherAExams.status, 403);
  assert.equal(teacherAExams.data.code, "MODULE_NOT_ENTITLED");

  const teacherAGradebook = await apiJson("/api/gradebook/marks", { token: teacherALogin.data.token });
  assert.equal(teacherAGradebook.status, 403);
  assert.equal(teacherAGradebook.data.code, "MODULE_NOT_ENTITLED");

  const teacherBExams = await apiJson("/api/exam-timetables", { token: teacher1Login.data.token });
  assert.equal(teacherBExams.status, 200);

  // Admin with Transport create=true, edit=false: POST /student-transports/pay must check 'edit' (403), NOT 'create'
  const transportCreateOnlyUser = await User.create({
    name: "Transport Creator",
    email: "transport.creator@veda.com",
    password: "password123",
    roleId: adminRoleDoc._id,
    schoolId: schoolB._id,
    status: "active",
  });
  await PlatformAdmin.create({
    userId: transportCreateOnlyUser._id,
    fullName: "Transport Creator",
    email: "transport.creator@veda.com",
    adminType: "School Admin",
    schoolId: schoolB._id,
    status: "active",
    isDraft: false,
    inviteStatus: "accepted",
    permissions: [{ module: "Transport", view: true, create: true, edit: false, delete: false }],
  });
  const tCreatorLogin = await apiJson("/api/auth/login", {
    method: "POST",
    body: { email: "transport.creator@veda.com", password: "password123", role: "admin" },
  });
  assert.equal(tCreatorLogin.status, 200);

  const payBlocked = await apiJson("/api/transport/student-transports/pay", {
    method: "POST",
    token: tCreatorLogin.data.token,
    body: { studentId: studentB._id, amount: 500 },
  });
  assert.equal(payBlocked.status, 403);
  assert.equal(payBlocked.data.code, "FORBIDDEN_MODULE_ACTION");

  // -------------------------------------------------------------------------
  // AUDIT REGRESSION 4: /api/auth/refresh & /api/auth/entitlements return schoolEntitlements
  // -------------------------------------------------------------------------
  const refreshRes = await apiJson("/api/auth/refresh", {
    method: "POST",
    body: { refreshToken: studentALogin.data.refreshToken },
  });
  assert.equal(refreshRes.status, 200);
  assert.equal(refreshRes.data.schoolEntitlements.sis, true);
  assert.equal(refreshRes.data.schoolEntitlements.calendar, false);

  const liveEntitlementsRes = await apiJson("/api/auth/entitlements", {
    token: refreshRes.data.token,
  });
  assert.equal(liveEntitlementsRes.status, 200);
  assert.equal(liveEntitlementsRes.data.schoolEntitlements.sis, true);
  assert.equal(liveEntitlementsRes.data.schoolEntitlements.communication, false);

  // Token rotation: old refreshToken is revoked, active session stays valid across refresh, new access token works
  const reusedRefreshRes = await apiJson("/api/auth/refresh", {
    method: "POST",
    body: { refreshToken: studentALogin.data.refreshToken },
  });
  assert.equal(reusedRefreshRes.status, 401);
  assert.equal(reusedRefreshRes.data.code, "REVOKED_REFRESH_TOKEN");

  const rotatedTokenAllowed = await apiJson(`/api/students/${studentADoc._id}`, {
    token: refreshRes.data.token,
  });
  assert.equal(rotatedTokenAllowed.status, 200);

  // Logout clears active session and revokes the current refresh token
  const logoutRes = await apiJson("/api/auth/logout", {
    method: "POST",
    token: refreshRes.data.token,
    body: { refreshToken: refreshRes.data.refreshToken },
  });
  assert.equal(logoutRes.status, 200);

  const postLogoutAccess = await apiJson(`/api/students/${studentADoc._id}`, {
    token: refreshRes.data.token,
  });
  assert.equal(postLogoutAccess.status, 401);

  const postLogoutRefresh = await apiJson("/api/auth/refresh", {
    method: "POST",
    body: { refreshToken: refreshRes.data.refreshToken },
  });
  assert.equal(postLogoutRefresh.status, 401);

  // New login replaces activeSession.sessionId and blocks previous session's access token
  const firstSession = await apiJson("/api/auth/login", {
    method: "POST",
    body: { email: "student.alpha@veda.com", password: "password123", role: "student" },
  });
  assert.equal(firstSession.status, 200);

  const secondSession = await apiJson("/api/auth/login", {
    method: "POST",
    body: { email: "student.alpha@veda.com", password: "password123", role: "student" },
  });
  assert.equal(secondSession.status, 200);

  const replacedTokenBlocked = await apiJson(`/api/students/${studentADoc._id}`, {
    token: firstSession.data.token,
  });
  assert.equal(replacedTokenBlocked.status, 401);
  assert.equal(replacedTokenBlocked.data.code, "SESSION_REPLACED");

  // Lightweight health check returns 200 without leaking secrets or DB details
  const healthRes = await apiJson("/health");
  assert.equal(healthRes.status, 200);
  assert.deepEqual(healthRes.data, { status: "ok" });

  // Static uploads serving: existing file returns 200; missing file returns 404 JSON
  const fs = require("node:fs");
  const path = require("node:path");
  const uploadsDir = path.resolve(__dirname, "../public/uploads");
  fs.mkdirSync(uploadsDir, { recursive: true });
  const testUploadName = `test-upload-${Date.now()}.txt`;
  const testUploadPath = path.join(uploadsDir, testUploadName);
  fs.writeFileSync(testUploadPath, "veda-static-upload-ok", "utf8");
  try {
    const staticOk = await fetch(`${baseUrl}/uploads/${testUploadName}`);
    assert.equal(staticOk.status, 200);
    assert.equal(await staticOk.text(), "veda-static-upload-ok");

    const staticMissing = await apiJson(`/uploads/missing-${testUploadName}`);
    assert.equal(staticMissing.status, 404);
    assert.equal(staticMissing.data.success, false);
    assert.match(staticMissing.data.message, /Uploaded file not found/);
  } finally {
    if (fs.existsSync(testUploadPath)) fs.unlinkSync(testUploadPath);
  }
});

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
let SetupWizard;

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

async function seedRoles() {
  const roleNames = ["superadmin", "admin", "teacher", "parent", "staff", "student", "hr"];
  const roles = {};
  for (const name of roleNames) {
    roles[name] = await Role.create({ name });
  }

  const perms = [
    { name: "view_student", module: "Student" },
    { name: "create_student", module: "Student" },
    { name: "edit_student", module: "Student" },
    { name: "delete_student", module: "Student" },
  ];
  for (const p of perms) {
    const perm = await Permission.create(p);
    await RolePermission.create({ roleId: roles.admin._id, permissionId: perm._id });
    await RolePermission.create({ roleId: roles.superadmin._id, permissionId: perm._id });
  }
  return roles;
}

async function loginAs(email, password, role) {
  const res = await apiJson("/api/auth/login", {
    method: "POST",
    body: { email, password, role },
  });
  assert.equal(res.status, 200, `Login failed for ${email}: ${JSON.stringify(res.data)}`);
  return res.data.token;
}

test("Bulk import works across Student, Parent, Staff for both Admin and SuperAdmin", async () => {
  process.env.JWT_SECRET = process.env.JWT_SECRET || "test_secret_bulk_import";
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());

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
  SetupWizard = require("../src/modules/setupWizard/setupWizardModel");

  app = require("../src/app");
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    const roles = await seedRoles();

    // School A (Admin with SIS + HR permissions, existing Grade 1 Section A)
    const adminUserAId = new mongoose.Types.ObjectId();
    const schoolA = await School.create({
      name: "Alpha Academy",
      ownerUserId: adminUserAId,
      workspaceId: new mongoose.Types.ObjectId(),
    });
    await SetupWizard.create({
      userId: adminUserAId,
      schoolId: schoolA._id,
      setupStatus: "completed",
      enabledModules: ["sis", "hr", "communication", "calendar", "exams", "fees", "transport"],
    });
    const secA = await Section.create({ name: "A", capacity: 40, schoolId: schoolA._id });
    const grade1A = await ClassModel.create({
      name: "Grade 1",
      sections: [secA._id],
      capacity: "40",
      schoolId: schoolA._id,
    });

    const adminUserA = await User.create({
      _id: adminUserAId,
      name: "Admin Alpha",
      email: "admin.alpha@veda.test",
      password: "Password@123",
      roleId: roles.admin._id,
      schoolId: schoolA._id,
      status: "active",
    });
    await PlatformAdmin.create({
      userId: adminUserA._id,
      fullName: "Admin Alpha",
      adminType: "School Admin",
      email: "admin.alpha@veda.test",
      employeeId: "EMP-BULK-A",
      schoolId: schoolA._id,
      status: "active",
      isDraft: false,
      permissions: [
        { module: "SIS", view: true, create: true, edit: true, delete: true },
        { module: "Students", view: true, create: true, edit: true, delete: true },
        { module: "HR", view: true, create: true, edit: true, delete: true },
      ],
    });

    // School B (SuperAdmin, ZERO classes/sections pre-created!)
    const superUserBId = new mongoose.Types.ObjectId();
    const schoolB = await School.create({
      name: "Beta Public School",
      ownerUserId: superUserBId,
      workspaceId: new mongoose.Types.ObjectId(),
    });
    await User.create({
      _id: superUserBId,
      name: "SuperAdmin Beta",
      email: "super.beta@veda.test",
      password: "Password@123",
      roleId: roles.superadmin._id,
      schoolId: schoolB._id,
      status: "active",
    });

    const adminTokenA = await loginAs("admin.alpha@veda.test", "Password@123", "admin");
    const superTokenB = await loginAs("super.beta@veda.test", "Password@123", "superadmin");

    // 1. Admin SIS Student Bulk Import:
    const studentImportPayloadA = {
      students: [
        {
          Name: "Suraj Malhotra",
          Class: "Class 1",
          Section: "Section A",
          "Date of Birth": 42139,
          Gender: "Male",
          Fees: "Paid",
          "Father Name": "Rajesh Malhotra",
          "Father Phone": "9876543210",
          "Father Email": "rajesh.malhotra@example.com",
          personalInfo: {
            name: "Suraj Malhotra",
            class: "Class 1",
            section: "Section A",
            password: "default123",
            fees: "Paid",
          },
        },
        {
          Student_Name: "Myra Malhotra",
          "Class Name": "Class 2",
          "Section Name": "b",
          "Date of Birth": "42500",
          Gender: "Female",
          Fees: "Unpaid",
          "Father Name": "Rajesh Malhotra",
          "Father Phone": "9876543210",
          "Father Email": "rajesh.malhotra@example.com",
          personalInfo: {
            password: "default123",
          },
        },
      ],
    };

    const stuResA = await apiJson("/api/students/import", {
      method: "POST",
      token: adminTokenA,
      body: studentImportPayloadA,
    });
    assert.equal(stuResA.status, 201, `Student import failed: ${JSON.stringify(stuResA.data)}`);
    assert.equal(stuResA.data.errors.length, 0, `Unexpected student errors: ${JSON.stringify(stuResA.data.errors)}`);
    assert.equal(stuResA.data.imported.length, 2);
    assert.equal(stuResA.data.imported[0].class, "Grade 1");
    assert.equal(stuResA.data.imported[0].section, "A");
    assert.equal(stuResA.data.imported[1].class, "Grade 2");
    assert.equal(stuResA.data.imported[1].section, "b");

    const dbStudentsA = await Student.find({ schoolId: schoolA._id }).lean();
    assert.equal(dbStudentsA.length, 2);
    const myra = dbStudentsA.find((s) => s.personalInfo.name === "Myra Malhotra");
    assert.equal(myra.personalInfo.fees, "Due");
    assert.match(myra.personalInfo.DOB, /^\d{4}-\d{2}-\d{2}$/);
    const suraj = dbStudentsA.find((s) => s.personalInfo.name === "Suraj Malhotra");
    assert.equal(String(suraj.personalInfo.class), String(grade1A._id));
    assert.equal(String(suraj.parent), String(myra.parent));

    // 2. Admin SIS Parent Bulk Import (Father Name + Father Phone, Linked Student ID, and "N/A" placeholder)
    const soloStuRes = await apiJson("/api/students/import", {
      method: "POST",
      token: adminTokenA,
      body: {
        students: [{ Name: "Kabir Yadav", Class: "I", Section: "a" }],
      },
    });
    assert.equal(soloStuRes.status, 201);
    const kabirStdId = soloStuRes.data.imported[0].stdId;

    const parentResA = await apiJson("/api/parents/import", {
      method: "POST",
      token: adminTokenA,
      body: [
        {
          "Father Name": "Suresh Yadav",
          "Father Phone": "9123456780",
          "Father Email": "suresh.yadav@example.com",
          "Student ID": kabirStdId,
          Role: "Father",
        },
        {
          Name: "Anita Verma",
          Phone: "9123456781",
          Email: "anita.verma@example.com",
          "Linked Student ID": "N/A",
          Role: "Mother",
        },
      ],
    });
    assert.equal(parentResA.status, 201, `Parent import failed: ${JSON.stringify(parentResA.data)}`);
    assert.equal(parentResA.data.errors.length, 0, `Parent errors: ${JSON.stringify(parentResA.data.errors)}`);
    assert.equal(parentResA.data.imported.length, 2);

    const linkedKabir = await Student.findOne({ schoolId: schoolA._id, "personalInfo.stdId": kabirStdId }).lean();
    assert.ok(linkedKabir.parent, "Kabir should be linked to Suresh Yadav");

    // 3. Admin SIS Staff Bulk Import (lowercase headers, "HR" role, lowercase "active" status)
    const staffResA = await apiJson("/api/staff/import", {
      method: "POST",
      token: adminTokenA,
      body: [
        {
          name: "Priya HR",
          "Email Id": "priya.hr@alpha.test",
          role: "HR",
          department: "Human Resources",
          status: "active",
          phone: "9988776655",
        },
        {
          "Staff Name": "Vikram Teacher",
          Email: "vikram.teacher@alpha.test",
          Role: "teacher",
          Department: "Mathematics",
          Status: "on leave",
          "Assigned Classes": "Grade 1, Grade 2",
        },
      ],
    });
    assert.equal(staffResA.status, 201, `Staff import failed: ${JSON.stringify(staffResA.data)}`);
    assert.equal(staffResA.data.errors.length, 0, `Staff errors: ${JSON.stringify(staffResA.data.errors)}`);
    assert.equal(staffResA.data.imported.length, 2);

    const priya = await Staff.findOne({ schoolId: schoolA._id, "personalInfo.email": "priya.hr@alpha.test" }).lean();
    assert.equal(priya.personalInfo.role, "HR");
    assert.equal(priya.status, "Active");
    const vikram = await Staff.findOne({ schoolId: schoolA._id, "personalInfo.email": "vikram.teacher@alpha.test" }).lean();
    assert.equal(vikram.personalInfo.role, "Teacher");
    assert.equal(vikram.status, "On Leave");

    // 4. SuperAdmin Bulk Import in School B
    const superStuResB = await apiJson("/api/students/import", {
      method: "POST",
      token: superTokenB,
      body: {
        students: [
          {
            Name: "Anaya Singh",
            Class: "10th",
            Section: "A",
            "Father Name": "Vikram Singh",
            "Father Phone": "9000011111",
          },
        ],
      },
    });
    assert.equal(superStuResB.status, 201, `SuperAdmin student import failed: ${JSON.stringify(superStuResB.data)}`);
    assert.equal(superStuResB.data.errors.length, 0);
    assert.equal(superStuResB.data.imported.length, 1);
    assert.equal(superStuResB.data.imported[0].class, "Grade 10");

    const superParentResB = await apiJson("/api/parents/import", {
      method: "POST",
      token: superTokenB,
      body: [
        {
          Name: "Meera Nair",
          Phone: "9000022222",
          Email: "meera.nair@beta.test",
          Role: "Mother",
        },
      ],
    });
    assert.equal(superParentResB.status, 201, `SuperAdmin parent import failed: ${JSON.stringify(superParentResB.data)}`);
    assert.equal(superParentResB.data.errors.length, 0);
    assert.equal(superParentResB.data.imported.length, 1);

    const superStaffResB = await apiJson("/api/staff/import", {
      method: "POST",
      token: superTokenB,
      body: [
        {
          Name: "Rohan Principal",
          Email: "rohan.principal@beta.test",
          Role: "Principal",
          Department: "Administration",
          Status: "active",
        },
        {
          // Cross-school email already registered to a Staff User in School A should succeed in School B
          Name: "Priya HR Copy",
          Email: "priya.hr@alpha.test",
          Role: "HR",
          Department: "Human Resources",
          Status: "active",
        },
      ],
    });
    assert.equal(superStaffResB.status, 201, `SuperAdmin staff import failed: ${JSON.stringify(superStaffResB.data)}`);
    assert.equal(superStaffResB.data.errors.length, 0, `SuperAdmin staff errors: ${JSON.stringify(superStaffResB.data.errors)}`);
    assert.equal(superStaffResB.data.imported.length, 2);

    // Same-school User email collision (importing School A's own Admin email as Staff) must still error
    const sameSchoolStaffRes = await apiJson("/api/staff/import", {
      method: "POST",
      token: adminTokenA,
      body: [
        {
          Name: "Admin Duplicate",
          Email: "admin.alpha@veda.test",
          Role: "Admin",
          Department: "Admin",
        },
      ],
    });
    assert.equal(sameSchoolStaffRes.status, 201);
    assert.equal(sameSchoolStaffRes.data.imported.length, 0);
    assert.equal(sameSchoolStaffRes.data.errors.length, 1);
  } finally {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await mongoose.disconnect();
    if (mongod) {
      await mongod.stop();
    }
  }
});

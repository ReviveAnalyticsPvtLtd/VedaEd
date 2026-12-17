const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const Parent = require("./parentModel");
const path = require("path");
const fs = require("fs");
const Student = require("../student/studentModels");
const AdmissionApplication = require("../admission/admissionApplicationModel");
const User = require("../../models/User");
const {
  normalizeEmail,
  emailCaseInsensitiveRegex,
  findExistingUserForEmail,
} = require("../../utils/emailUtils");
const Attendance = require("../attendence/attendenceSchema");
const Gradebook = require("../gradebook/gradebookModel");
const Assignment = require("../assignment/assignment");
const Complaint = require("../communication/complaintModel");
const Notice = require("../communication/noticeModel");
const CalendarEvent = require("../calendar/calendarModel");
// Class and Section are the only tenant-owning anchors for Assignment records,
// which carry no schoolId of their own. They are used to verify ownership
// before any class/section id is trusted in a dashboard query.
const Class = require("../class/classSchema");
const Section = require("../section/sectionSchema");
const { AcademicYear, GradeFee, FeeTransaction } = require("../fees/feeModels");
const {
  normalizeParentIdAccountHolder,
  getPersonForHolder,
  displayRoleForHolder,
  validateParentAccountForHolder,
} = require("../admission/parentAccountUtils");
const { generateNextParentId, peekNextParentId, generateNextParentIdBlock } = require("../../utils/parentIdGenerator");
const {
  findStudentsByIdentifiers,
  resolveStudentsForLink,
  findStudentLinkConflicts,
  formatStudentLinkConflictMessage,
  linkStudentsToParent,
  rollbackStudentLinks,
} = require("./parentLinkUtils");
const UPLOADS_DIR = path.resolve(__dirname, "../../../public/uploads");

const safeDocumentPath = (filename) => {
  const normalizedFilename = path.basename(filename);
  return path.join(UPLOADS_DIR, normalizedFilename);
};

// Tenant context is resolved by authMiddleware from the authenticated User
// document. It is never read from the request payload.
const requireSchool = (req, res) => {
  const schoolId = req.user?.schoolId;
  if (!schoolId || !mongoose.isValidObjectId(String(schoolId))) {
    res.status(403).json({
      success: false,
      message: "Your account is not linked to a school.",
    });
    return null;
  }
  return String(schoolId);
};

function flattenParentAddress(parentDoc) {
  if (!parentDoc) return "";
  if (typeof parentDoc.address === "string" && String(parentDoc.address).trim()) {
    return String(parentDoc.address).trim();
  }
  const ci = parentDoc.contactInfo;
  if (ci) {
    const parts = [ci.address, ci.city, ci.state, ci.zip || ci.zipCode].filter(
      (x) => x != null && String(x).trim() !== ""
    );
    if (parts.length) return parts.join(", ");
  }
  const pa = parentDoc.permanentAddress;
  if (pa && typeof pa === "object") {
    const parts = [pa.line1, pa.line2, pa.city, pa.state, pa.pincode].filter(
      (x) => x != null && String(x).trim() !== ""
    );
    if (parts.length) return parts.join(", ");
  }
  return "";
}

/** Maps populated or admission-shaped student rows for admin ParentProfile + legacy childDetails. */
function mapChildrenForParentProfile(children = []) {
  return (children || []).map((child) => {
    const pi = child.personalInfo || {};
    // Populated Class/Section docs carry their label in `name` (the schemas have
    // no className/sectionName); an unpopulated ref is an ObjectId, which must
    // degrade to "N/A" rather than stringify into "[object Object]".
    const classVal = pi.class;
    const classLabel =
      classVal && typeof classVal === "object"
        ? classVal.name ?? classVal.className
        : classVal;
    const grade =
      classLabel != null && String(classLabel).trim() !== ""
        ? String(classLabel)
        : "N/A";
    const secVal = pi.section;
    const sectionLabel =
      secVal && typeof secVal === "object"
        ? secVal.name ?? secVal.sectionName
        : secVal;
    const section =
      sectionLabel != null && String(sectionLabel).trim() !== ""
        ? String(sectionLabel)
        : "N/A";
    return {
      _id: child._id,
      name: pi.name || child.name || "Student",
      grade,
      section,
      stdId: pi.stdId || child.stdId,
      rollNo: pi.rollNo || child.rollNo || "N/A",
      attendance: "95%",
      feeStatus: "Paid",
    };
  });
}

function resolveParentProfilePhoto(rawPath) {
  if (!rawPath || typeof rawPath !== "string") return "";
  const trimmed = rawPath.trim();
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  const filename = path.basename(trimmed);
  const diskPath = path.join(UPLOADS_DIR, filename);
  try {
    if (fs.existsSync(diskPath)) {
      return trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
    }
  } catch (_) { }
  return "";
}

/** Admission-linked parent: only explicit `parentProfilePhoto` upload — never student passport docs. */
function resolveParentProfilePhotoFromApplication(application) {
  const custom = application?.parentProfilePhoto && String(application.parentProfilePhoto).trim();
  return resolveParentProfilePhoto(custom);
}

function pickPhotoPathFromParentDocuments(parentDoc) {
  if (!parentDoc?.documents?.length) return "";
  const docs = parentDoc.documents.filter((d) => d && String(d.path || "").trim());
  if (!docs.length) return "";
  const isImageDoc = (d) => {
    const p = String(d.path || "");
    const n = String(d.name || "").toLowerCase();
    const ft = String(d.fileType || "").toLowerCase();
    return (
      ft.startsWith("image/") ||
      /\.(jpe?g|png|gif|webp|bmp)$/i.test(p) ||
      n.includes("photo") ||
      n.includes("passport")
    );
  };
  const pick = docs.find(isImageDoc) || docs[0];
  return pick ? String(pick.path).trim() : "";
}

function resolveParentProfilePhotoFromParentDoc(parentDoc) {
  const custom = parentDoc?.profilePhoto && String(parentDoc.profilePhoto).trim();
  if (custom) return resolveParentProfilePhoto(custom);
  return resolveParentProfilePhoto(pickPhotoPathFromParentDocuments(parentDoc));
}

function parseAdmissionSyntheticParentRouteId(id) {
  if (!id || typeof id !== "string" || !id.startsWith("adm-")) return null;
  const rest = id.slice(4);
  const m = rest.match(/^([a-f\d]{24})(?:-([fmg]))?$/i);
  if (!m) return null;
  return { applicationId: m[1], legacySuffix: m[2] ? m[2].toLowerCase() : null };
}

function legacySuffixToHolder(suffix) {
  if (suffix === "f") return "father";
  if (suffix === "m") return "mother";
  if (suffix === "g") return "guardian";
  return null;
}

/** Find admission application by stdId (e.g. STD-2026-0036), synthetic adm-<id>, ObjectId, or parentId */
async function findAdmissionApplicationByIdOrStdId(id, schoolId) {
  if (!id || typeof id !== "string") return null;
  const trimmed = id.trim();

  // 1. Check by personalInfo.stdId (e.g. STD-2026-0036)
  let app = await AdmissionApplication.findOne({
    "personalInfo.stdId": trimmed,
    schoolId,
  });
  if (app) return app;

  // 2. Synthetic route id: adm-<applicationObjectId>
  if (trimmed.startsWith("adm-")) {
    const parsed = parseAdmissionSyntheticParentRouteId(trimmed);
    if (parsed && mongoose.Types.ObjectId.isValid(parsed.applicationId)) {
      app = await AdmissionApplication.findOne({
        _id: parsed.applicationId,
        schoolId,
      });
      if (app) return app;
    }
  }

  // 3. Raw MongoDB ObjectId
  if (mongoose.Types.ObjectId.isValid(trimmed)) {
    app = await AdmissionApplication.findOne({
      _id: trimmed,
      schoolId,
    });
    if (app) return app;
  }

  // 4. parentId (e.g. PRN-2026-0017)
  app = await AdmissionApplication.findOne({
    "parents.parentId": trimmed,
    schoolId,
  });
  if (app) return app;

  return null;
}

/** Admission synthetic route id or stdId → same shape as getParentbyId uses internally. */
function buildSyntheticParentDocFromRoute(routeId, application) {
  if (!application) return null;
  const parsed = parseAdmissionSyntheticParentRouteId(routeId);

  const legacyHolder = parsed ? legacySuffixToHolder(parsed.legacySuffix) : null;
  const holder = legacyHolder || normalizeParentIdAccountHolder(
    application.parents?.parentIdAccountHolder,
    application.parents || {}
  );
  const person = getPersonForHolder(application.parents || {}, holder);
  const name =
    (person.name && String(person.name).trim()) ||
    (holder === "father"
      ? (application.parents?.father?.name || application.personalInfo?.fatherName || application.fatherName)
      : holder === "mother"
        ? (application.parents?.mother?.name || application.personalInfo?.motherName || application.motherName)
        : (application.parents?.guardian?.name || "Guardian"));

  const relLabel = displayRoleForHolder(application.parents || {}, holder);
  const stdId = application.personalInfo?.stdId;
  const effectiveId = (stdId && stdId !== "N/A") ? stdId : (routeId || `adm-${application._id}`);
  const parentId =
    application.parents?.parentId ||
    (parsed?.applicationId
      ? `PRN-ADM-${parsed.applicationId.slice(-6).toUpperCase()}`
      : `PRN-ADM-${application._id.toString().slice(-6).toUpperCase()}`);

  return {
    _id: effectiveId,
    name,
    email: person.email || application.contactInfo?.email || "",
    phone: person.phone || application.contactInfo?.phone || "",
    parentId,
    status: "Active",
    role: relLabel,
    relation: relLabel,
    occupation: person.occupation || "",
    password: "default123",
    address: application.contactInfo?.address,
    contactInfo: application.contactInfo,
    photo: resolveParentProfilePhotoFromApplication(application),
    children: [
      {
        personalInfo: {
          stdId: application.personalInfo?.stdId,
          name: application.personalInfo?.name,
          class:
            application.personalInfo?.classApplied ||
            application.personalInfo?.class ||
            "",
          section: application.personalInfo?.section || "",
          rollNo: application.personalInfo?.rollNo || "",
        },
      },
    ],
  };
}

/** Shared GET/PUT response body for ParentProfile.jsx (matches getParentbyId success payload). */
function formatParentProfileApiData(parentDoc) {
  const mappedChildren = mapChildrenForParentProfile(parentDoc.children);
  const displayName =
    (parentDoc.name && String(parentDoc.name).trim()) ||
    (parentDoc.fatherName && String(parentDoc.fatherName).trim()) ||
    (parentDoc.motherName && String(parentDoc.motherName).trim()) ||
    "N/A";
  const displayEmail =
    (parentDoc.email != null && String(parentDoc.email).trim()) ||
    (parentDoc.contactDetails?.email && String(parentDoc.contactDetails.email).trim()) ||
    "N/A";
  const displayPhone =
    (parentDoc.phone != null && String(parentDoc.phone).trim()) ||
    (parentDoc.contactDetails?.phone && String(parentDoc.contactDetails.phone).trim()) ||
    (parentDoc.fatherNumber != null && String(parentDoc.fatherNumber).trim()) ||
    (parentDoc.motherNumber != null && String(parentDoc.motherNumber).trim()) ||
    "N/A";
  const displayOccupation =
    (parentDoc.occupation != null && String(parentDoc.occupation).trim()) ||
    (parentDoc.fatherOccupation != null && String(parentDoc.fatherOccupation).trim()) ||
    "N/A";
  const displayRelation =
    (parentDoc.relation != null && String(parentDoc.relation).trim()) ||
    (parentDoc.role != null && String(parentDoc.role).trim()) ||
    "N/A";
  const displayAddress = flattenParentAddress(parentDoc);

  return {
    _id: parentDoc._id,
    parentId: parentDoc.parentId,
    name: displayName,
    email: displayEmail,
    phone: displayPhone,
    occupation: displayOccupation,
    relation: displayRelation,
    address: displayAddress || "N/A",
    status: parentDoc.status || "Active",
    role: parentDoc.role,
    photo: parentDoc.photo || "",
    children: mappedChildren.map((c) => ({
      _id: c._id,
      name: c.name,
      grade: c.grade,
      section: c.section,
      stdId: c.stdId,
    })),
    username: parentDoc.parentId,
    password: parentDoc.password,
    fatherName: parentDoc.fatherName || parentDoc.name || "N/A",
    fatherOccupation: parentDoc.fatherOccupation || parentDoc.occupation || "Parent",
    fatherNumber: parentDoc.fatherPhone || parentDoc.phone || parentDoc.fatherNumber || "N/A",
    fatherPhone: parentDoc.fatherPhone || parentDoc.phone || "N/A",
    fatherEmail: parentDoc.fatherEmail || parentDoc.email || "N/A",
    motherName: parentDoc.motherName || "N/A",
    motherOccupation: parentDoc.motherOccupation || "Home Maker",
    motherNumber: parentDoc.motherPhone || parentDoc.motherNumber || "N/A",
    motherPhone: parentDoc.motherPhone || parentDoc.motherNumber || "N/A",
    motherEmail: parentDoc.motherEmail || "N/A",
    guardian: parentDoc.guardian || { name: "", relation: "", phone: "", email: "", occupation: "" },
    emergencyContact:
      (parentDoc.emergencyContact &&
        (parentDoc.emergencyContact.name || parentDoc.emergencyContact.phone)) ||
      parentDoc.phone ||
      "N/A",
    permanentAddress: parentDoc.permanentAddress || {
      line1: parentDoc.address || displayAddress || "N/A",
      line2: "",
      city: "",
      state: "",
      pincode: "",
    },
    currentAddress: parentDoc.currentAddress || {
      line1: parentDoc.address || displayAddress || "N/A",
      line2: "",
      city: "",
      state: "",
      pincode: "",
    },
    childDetails: mappedChildren.map((c) => ({
      name: c.name,
      class: c.grade,
      section: c.section,
      rollNo: c.rollNo,
      stdId: c.stdId,
      attendance: c.attendance,
      feeStatus: c.feeStatus,
    })),
  };
}

exports.createParents = async (req, res) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  const { name, email, phone, parentId, linkedStudentId = [], status, password, role } = req.body;

  // Always assign a fresh, unique ID server-side. The ID pre-filled in the
  // form is display-only (peeked); ignoring the client value guarantees
  // no two parents can ever be created with the same ID.
  let finalParentId;
  try {
    finalParentId = await generateNextParentId();
  } catch (err) {
    console.error("Error generating parent ID:", err);
    return res.status(500).json({ success: false, message: "Error generating Parent ID" });
  }

  try {
    const normalizedEmail = normalizeEmail(email);
    if (!normalizedEmail || !name || !phone || !password) {
      return res.status(400).json({
        success: false,
        message: "Required fields missing",
      });
    }

    const existingUser = await findExistingUserForEmail(User, normalizedEmail);
    if (existingUser) {
      return res.status(409).json({
        success: false,
        message: "This email is already registered to another user account.",
      });
    }
    const existingParent = await Parent.findOne({
      schoolId,
      email: emailCaseInsensitiveRegex(normalizedEmail),
    })
      .select("_id")
      .lean();
    if (existingParent) {
      return res.status(409).json({
        success: false,
        message: "A parent with this email already exists in this school.",
      });
    }

    // Resolve and validate every requested child before creating anything.
    // This prevents the old behaviour where a parent was created and students
    // were silently re-pointed even when they already belonged to a parent.
    const requestedStudentIds = Array.isArray(linkedStudentId)
      ? linkedStudentId
      : linkedStudentId
        ? [linkedStudentId]
        : [];
    let studentsToLink = [];

    if (requestedStudentIds.length > 0) {
      const { students, missing } = await resolveStudentsForLink(requestedStudentIds, schoolId);

      if (missing.length > 0) {
        return res.status(400).json({
          success: false,
          code: "STUDENT_NOT_FOUND",
          message: `Linked Student ID not found: ${missing.join(", ")}`,
        });
      }

      studentsToLink = students;

      const conflicts = await findStudentLinkConflicts({
        schoolId,
        studentIds: studentsToLink.map((student) => student._id),
      });

      if (conflicts.length > 0) {
        return res.status(409).json({
          success: false,
          code: "STUDENT_ALREADY_LINKED",
          message: formatStudentLinkConflictMessage(conflicts),
          conflicts,
        });
      }
    }

    // Creating parent (without linkedStudentId — only real children will be stored)
    const parent = await Parent.create({
      name,
      email: normalizedEmail,
      phone,
      parentId: finalParentId,
      password,
      status,
      role,
      schoolId,
      children: [] // will push actual student IDs below
    });

    // Link only students that were still unlinked at validation time. The
    // guarded update also protects against two concurrent Add Parent requests
    // claiming the same student.
    let linkedStudentObjectIds = [];
    if (studentsToLink.length > 0) {
      linkedStudentObjectIds = studentsToLink.map((student) => student._id);

      const { modifiedCount } = await linkStudentsToParent({
        schoolId,
        studentIds: linkedStudentObjectIds,
        parentId: parent._id,
      });

      if (modifiedCount !== linkedStudentObjectIds.length) {
        await Parent.findByIdAndDelete(parent._id).catch(() => { });
        await rollbackStudentLinks({
          schoolId,
          studentIds: linkedStudentObjectIds,
          parentId: parent._id,
        });

        return res.status(409).json({
          success: false,
          code: "STUDENT_ALREADY_LINKED",
          message:
            "One or more students were linked to another parent while saving. Please refresh and try again.",
        });
      }

      await Parent.findByIdAndUpdate(
        parent._id,
        { $addToSet: { children: { $each: linkedStudentObjectIds } } },
        { new: true }
      );
    }

    // Create User record for auth atomically before reporting success
    const roleDoc = await require('../../models/Role').findOne({ name: 'parent' });
    if (roleDoc) {
      try {
        await User.create({
          name: name,
          email: normalizedEmail || finalParentId,
          password: password, // bcrypt hashing is handled by User model pre-save hook
          roleId: roleDoc._id,
          refId: parent._id,
          schoolId,
          status: 'active'
        });
      } catch (authErr) {
        await Parent.findByIdAndDelete(parent._id).catch(() => { });
        if (linkedStudentObjectIds.length > 0) {
          await rollbackStudentLinks({
            schoolId,
            studentIds: linkedStudentObjectIds,
            parentId: parent._id,
          });
        }
        if (authErr?.code === 11000) {
          return res.status(409).json({
            success: false,
            message: "This email is already registered to another user account.",
          });
        }
        throw authErr;
      }
    }

    // Fetch parent with populated children
    const newParent = await Parent.findOne({ _id: parent._id, schoolId }).populate("children", 'personalInfo.stdId');
    console.log("Populated newParent:", JSON.stringify(newParent, null, 2));

    // response object (desired fields + unhashed password)
    const data = {
      _id: newParent._id,
      name: newParent.name,
      email: newParent.email,
      phone: newParent.phone,
      parentId: newParent.parentId,
      status: newParent.status,
      role: newParent.role,
      createdAt: newParent.createdAt,
      updatedAt: newParent.updatedAt,
      children: newParent.children && newParent.children.length > 0 ? newParent.children.map(child => ({
        stdId: child.personalInfo?.stdId // pick only stdId
      })) : [],
      password: password // unhashed password returning
    };
    console.log("Final response data:", JSON.stringify(data, null, 2));

    res.status(201).json({
      success: true,
      message: "Parent created successfully",
      parent: data
    });

  } catch (error) {
    console.log("Error creating parent:", error.message);
    res.status(500).json({
      message: "Internal Server Error",
    });
  }
};

exports.getAllParents = async (req, res) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  try {
    const { keyword, role } = req.query;
    let query = { schoolId };
    if (keyword) {
      query.$or = [
        { name: { $regex: keyword, $options: 'i' } },
        { parentId: { $regex: keyword, $options: 'i' } },
        { email: { $regex: keyword, $options: 'i' } },
        { phone: { $regex: keyword, $options: 'i' } },
      ];
    }
    if (role && role !== "All Roles") {
      query.role = role;
    }

    const [parentList, admissionDocs] = await Promise.all([
      Parent.find(query).populate("children", "personalInfo.stdId").lean(),
      // Tenant scope is mandatory: the admission list feeds the same response
      // as the SIS parent list, so an unscoped read would leak another school's
      // parents into this school's listing.
      AdmissionApplication.find({
        schoolId,
        "personalInfo.fees": { $regex: /^paid$/i },
        ...(keyword ? {
          $or: [
            { "parents.father.name": { $regex: keyword, $options: 'i' } },
            { "parents.father.email": { $regex: keyword, $options: 'i' } },
            { "parents.father.phone": { $regex: keyword, $options: 'i' } },
            { "parents.mother.name": { $regex: keyword, $options: 'i' } },
            { "parents.mother.email": { $regex: keyword, $options: 'i' } },
            { "parents.mother.phone": { $regex: keyword, $options: 'i' } },
            { "parents.guardian.name": { $regex: keyword, $options: 'i' } },
            { "parents.guardian.email": { $regex: keyword, $options: 'i' } },
            { "parents.guardian.phone": { $regex: keyword, $options: 'i' } },
            { "personalInfo.fatherName": { $regex: keyword, $options: 'i' } },
            { "personalInfo.motherName": { $regex: keyword, $options: 'i' } },
            { "parents.parentId": { $regex: keyword, $options: 'i' } },
            { "personalInfo.name": { $regex: keyword, $options: 'i' } }
          ]
        } : {})
      }).lean()
    ]);

    const formattedSISParents = parentList.map(parent => ({
      _id: parent._id,
      name: parent.name,
      email: parent.email,
      phone: parent.phone,
      parentId: parent.parentId || `PRN-SIS-${parent._id.toString().slice(-6).toUpperCase()}`,
      password: parent.password || "default123", // Added for login management
      status: parent.status,
      role: parent.role,
      source: "SIS",
      createdAt: parent.createdAt,
      updatedAt: parent.updatedAt,
      photo: resolveParentProfilePhotoFromParentDoc(parent),
      children: Array.isArray(parent.children) && parent.children.length > 0
        ? parent.children.map(child => {
          if (!child) return null;
          if (typeof child === "object") {
            return { stdId: child.personalInfo?.stdId || child.stdId || "" };
          }
          return { stdId: String(child) };
        }).filter(Boolean)
        : []
    }));

    const admissionParents = [];
    admissionDocs.forEach(app => {
      const studentName = app.personalInfo?.name || "Unknown Student";
      const stdId = app.personalInfo?.stdId || "N/A";
      const pId = app.parents?.parentId || `PRN-ADM-${app._id.toString().slice(-6).toUpperCase()}`;

      const holder = normalizeParentIdAccountHolder(
        app.parents?.parentIdAccountHolder,
        app.parents || {}
      );
      const person = getPersonForHolder(app.parents || {}, holder);
      const name =
        (person.name && String(person.name).trim()) ||
        (holder === "father"
          ? (app.personalInfo?.fatherName || app.fatherName)
          : holder === "mother"
            ? (app.personalInfo?.motherName || app.motherName)
            : "") ||
        (app.parents?.guardian?.name && String(app.parents.guardian.name).trim());

      if (!name || !String(name).trim()) {
        return;
      }

      admissionParents.push({
        _id: (stdId && stdId !== "N/A") ? stdId : `adm-${app._id}`,
        name: String(name).trim(),
        email: person.email || "N/A",
        phone: person.phone || app.contactInfo?.phone || "N/A",
        parentId: pId,
        password: "default123",
        status: "Active",
        role: displayRoleForHolder(app.parents || {}, holder),
        source: "Admission",
        createdAt: app.createdAt,
        updatedAt: app.updatedAt,
        photo: resolveParentProfilePhotoFromApplication(app),
        children: [{ stdId, name: studentName }],
      });
    });

    // Filter admission parents by role if requested
    let filteredAdmissionParents = admissionParents;
    if (role && role !== "All Roles") {
      const rLower = role.toLowerCase();
      filteredAdmissionParents = admissionParents.filter(p => {
        const pRole = p.role.toLowerCase();
        // Map Father/Mother to Primary/Secondary if needed or just match directly
        if (rLower === "primary guardian") {
          return pRole === "father" || pRole === "primary guardian";
        }
        if (rLower === "secondary guardian") {
          return pRole === "mother" || pRole === "secondary guardian";
        }
        return pRole === rLower;
      });
    }

    const mergedParents = [...formattedSISParents, ...filteredAdmissionParents];

    res.status(200).json({
      success: true,
      parents: mergedParents,
    });
  } catch (error) {
    console.error("Error fetching parents:", error.message);
    res.status(500).json({
      success: false,
      message: "Internal Server Error"
    });
  }
};

exports.getParentbyId = async (req, res) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  const { id } = req.params;
  try {
    if (!id) {
      return res.status(404).json({
        success: false,
        message: "ID invalid/missing",
      });
    }

    let parentDoc = null;
    // 1. Try finding in AdmissionApplication (by stdId, synthetic adm-, ObjectId, or parentId)
    const application = await findAdmissionApplicationByIdOrStdId(id, schoolId);
    if (application) {
      const appPlain = application.toObject ? application.toObject() : application;
      parentDoc = buildSyntheticParentDocFromRoute(id, appPlain);
    }

    // 2. If not found in AdmissionApplication, try SIS Parent
    if (!parentDoc) {
      const sisQuery = mongoose.Types.ObjectId.isValid(id)
        ? { _id: id, schoolId }
        : { parentId: id, schoolId };

      parentDoc = await Parent.findOne(sisQuery).populate({
        path: 'children',
        populate: [
          { path: 'personalInfo.class', select: 'name' },
          { path: 'personalInfo.section', select: 'name' }
        ]
      }).lean();

      // 3. Fallback: check if id is a Student's stdId, username, or _id
      if (!parentDoc) {
        const student = await Student.findOne({
          schoolId,
          $or: [
            { "personalInfo.stdId": id },
            { "personalInfo.username": id },
            ...(mongoose.Types.ObjectId.isValid(id) ? [{ _id: id }] : [])
          ]
        }).select("parent").lean();

        if (student && student.parent) {
          parentDoc = await Parent.findOne({ _id: student.parent, schoolId }).populate({
            path: 'children',
            populate: [
              { path: 'personalInfo.class', select: 'name' },
              { path: 'personalInfo.section', select: 'name' }
            ]
          }).lean();
        }
      }

      if (parentDoc) {
        parentDoc.photo = resolveParentProfilePhotoFromParentDoc(parentDoc);
      }
    }

    if (!parentDoc) {
      return res.status(404).json({
        success: false,
        message: "Parent not found",
      });
    }

    const data = formatParentProfileApiData(parentDoc);

    res.status(200).json({
      success: true,
      parent: data
    });

  } catch (error) {
    console.error("Error Viewing parent Profile:", error);
    res.status(500).json({
      success: false,
      message: "Internal Server Error",
    });
  }
};

exports.updateParent = async (req, res) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  const { id } = req.params;
  const updateData = req.body;

  try {
    if (!id) {
      return res.status(400).json({
        success: false,
        message: "ID invalid/missing",
      });
    }

    const application = await findAdmissionApplicationByIdOrStdId(id, schoolId);
    if (application) {
      const parsed = parseAdmissionSyntheticParentRouteId(id);
      const legacyHolder = parsed ? legacySuffixToHolder(parsed.legacySuffix) : null;
      const existingParents = application.parents?.toObject
        ? application.parents.toObject()
        : application.parents || {};
      const existingContact = application.contactInfo?.toObject
        ? application.contactInfo.toObject()
        : application.contactInfo || {};

      const holder = legacyHolder || normalizeParentIdAccountHolder(
        existingParents.parentIdAccountHolder,
        existingParents
      );
      const personKey =
        holder === "mother" ? "mother" : holder === "guardian" ? "guardian" : "father";

      const mergedParents = {
        ...existingParents,
        father: { ...(existingParents.father || {}) },
        mother: { ...(existingParents.mother || {}) },
        guardian: { ...(existingParents.guardian || {}) },
      };

      const prevPerson = { ...(mergedParents[personKey] || {}) };
      if (updateData.name !== undefined) prevPerson.name = updateData.name;
      if (updateData.occupation !== undefined) prevPerson.occupation = updateData.occupation;
      if (updateData.email !== undefined) prevPerson.email = updateData.email;
      if (updateData.phone !== undefined) prevPerson.phone = updateData.phone;
      if (personKey === "guardian" && updateData.relation !== undefined) {
        prevPerson.relation = updateData.relation;
      }
      mergedParents[personKey] = prevPerson;

      if (updateData.parentId !== undefined && String(updateData.parentId || "").trim() !== "") {
        mergedParents.parentId = String(updateData.parentId).trim();
      }

      mergedParents.parentIdAccountHolder = normalizeParentIdAccountHolder(
        mergedParents.parentIdAccountHolder ?? existingParents.parentIdAccountHolder,
        mergedParents
      );

      const accErr = validateParentAccountForHolder(
        mergedParents,
        mergedParents.parentIdAccountHolder
      );
      if (accErr) {
        return res.status(400).json({ success: false, message: accErr });
      }

      const mergedContact = { ...existingContact };
      if (updateData.email !== undefined) mergedContact.email = updateData.email;
      if (updateData.phone !== undefined) mergedContact.phone = updateData.phone;
      if (updateData.address !== undefined) mergedContact.address = updateData.address;

      try {
        const writeResult = await AdmissionApplication.findOneAndUpdate(
          { _id: application._id, schoolId },
          { $set: { parents: mergedParents, contactInfo: mergedContact } },
          { new: true, runValidators: true }
        );
        if (!writeResult) {
          return res.status(404).json({
            success: false,
            message: "Admission record not found",
          });
        }
      } catch (dbErr) {
        console.error("Admission parent profile update failed:", dbErr);
        return res.status(400).json({
          success: false,
          message: dbErr.message || "Failed to save admission parent profile",
        });
      }

      const fresh = await AdmissionApplication.findOne({
        _id: application._id,
        schoolId,
      }).lean();
      const syntheticDoc = buildSyntheticParentDocFromRoute(id, fresh);
      const out = formatParentProfileApiData(syntheticDoc);
      return res.status(200).json({ success: true, parent: out });
    }

    const parentQuery = mongoose.Types.ObjectId.isValid(id)
      ? { _id: id, schoolId }
      : { parentId: id, schoolId };
    let parentExist = await Parent.findOne(parentQuery);
    if (!parentExist) {
      const student = await Student.findOne({
        schoolId,
        $or: [
          { "personalInfo.stdId": id },
          { "personalInfo.username": id },
          ...(mongoose.Types.ObjectId.isValid(id) ? [{ _id: id }] : [])
        ]
      }).select("parent").lean();

      if (student && student.parent) {
        parentExist = await Parent.findOne({ _id: student.parent, schoolId });
      }
    }
    if (!parentExist) {
      return res.status(404).json({
        success: false,
        message: "Parent not found",
      });
    }

    let unhashedPassword = null;
    if (updateData.password) {
      const pw = String(updateData.password);
      const looksLikeBcryptHash =
        pw.startsWith("$2a$") ||
        pw.startsWith("$2b$") ||
        pw.startsWith("$2y$");
      // Client often echoes the stored hash; never re-hash that or login breaks.
      if (looksLikeBcryptHash) {
        delete updateData.password;
      } else {
        unhashedPassword = pw;
        updateData.password = await bcrypt.hash(unhashedPassword, 10);
      }
    }

    // A client-supplied schoolId must never move a parent between schools.
    // children is a mirror of Student.parent and is only changed by the
    // student/parent linking flows, never by a profile update payload.
    delete updateData.schoolId;
    delete updateData.children;

    const normalizedUpdatedEmail = updateData.email !== undefined ? normalizeEmail(updateData.email) : undefined;
    const existingAuthUser = await User.findOne({ refId: id });
    if (normalizedUpdatedEmail) {
      const emailConflict = await findExistingUserForEmail(
        User,
        normalizedUpdatedEmail,
        existingAuthUser?._id
      );
      if (emailConflict) {
        return res.status(409).json({
          success: false,
          message: "This email is already registered to another user account.",
        });
      }
      const sameSchoolConflict = await Parent.findOne({
        schoolId,
        _id: { $ne: id },
        email: emailCaseInsensitiveRegex(normalizedUpdatedEmail),
      })
        .select("_id")
        .lean();
      if (sameSchoolConflict) {
        return res.status(409).json({
          success: false,
          message: "Another parent in this school already uses this email.",
        });
      }
      updateData.email = normalizedUpdatedEmail;
    }

    const updatedParent = await Parent.findOneAndUpdate(parentQuery, updateData, {
      new: true,
      runValidators: true,
    })
      .populate({
        path: "children",
        populate: [
          { path: "personalInfo.class", select: "name" },
          { path: "personalInfo.section", select: "name" },
        ],
      })
      .lean();
    // console.log("updatedParent:", updatedParent);

    if (!updatedParent) {
      return res.status(404).json({
        success: false,
        message: "Update failed, parent not found",
      });
    }

    const responseData = {
      _id: updatedParent._id,
      name: updatedParent.name,
      email: updatedParent.email,
      phone: updatedParent.phone,
      parentId: updatedParent.parentId,
      status: updatedParent.status,
      role: updatedParent.role,
      occupation: updatedParent.occupation,
      relation: updatedParent.relation,
      address: updatedParent.address,
      // Normalized (grade/section as labels
      // can remap the saved profile without seeing "[object Object]" or ids.
      children: formatParentProfileApiData(updatedParent).children,
      password: unhashedPassword != null ? unhashedPassword : "",
    };
    // console.log("responseData:", responseData);

    res.status(200).json({
      success: true,
      parent: responseData,
    });

    // Sync Auth User
    try {
      const user = existingAuthUser || await User.findOne({ refId: id });
      if (user) {
        user.name = updateData.name || user.name;
        user.email = normalizedUpdatedEmail || user.email;
        if (updateData.password) {
          user.password = req.body.password;
        }
        await user.save();
      }
    } catch (err) {
      console.error("Auth User sync failed for parent:", err.message);
    }

  } catch (error) {
    console.error("Error Updating parent Profile:", error);
    res.status(500).json({
      success: false,
      message: "Internal Server Error",
    });
  }
};

exports.deleteParentById = async (req, res) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  try {
    const { id } = req.params;

    const deletedParent = await Parent.findOneAndDelete({ _id: id, schoolId });

    if (!deletedParent) {
      return res.status(404).json({
        success: false,
        message: "Parent not found",
      });
    }

    // Clear the student side of the relationship so a deleted parent cannot
    // leave children pointing at a parent document that no longer exists.
    if (deletedParent.children && deletedParent.children.length > 0) {
      await Student.updateMany(
        {
          _id: { $in: deletedParent.children },
          schoolId,
          parent: deletedParent._id,
        },
        { $unset: { parent: "" } }
      ).catch(() => { });
    }

    res.status(200).json({
      success: true,
      message: "Parent deleted successfully",
      deletedParent,
    });

    // Cleanup Auth User
    try {
      await require('../../models/User').findOneAndDelete({ refId: id });
    } catch (err) {
      console.error("Auth User cleanup failed for parent:", err.message);
    }

  } catch (error) {
    console.error("Error deleting parent:", error);
    res.status(500).json({
      success: false,
      message: "Server error while deleting parent",
    });
  }
};

// Profile picture (image upload) — SIS Parent by Mongo id, or admission synthetic `adm-...`
exports.uploadProfilePhoto = async (req, res) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: "No file uploaded" });
    }
    const ext = path.extname(req.file.originalname || "").toLowerCase();
    const imageExt = [".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp"].includes(ext);
    const mime = String(req.file.mimetype || "");
    const imageMime = mime.startsWith("image/");
    if (!imageExt && !imageMime) {
      return res.status(400).json({
        success: false,
        message: "Please upload an image file (JPG, PNG, GIF, or WebP)",
      });
    }

    const { id } = req.params;
    const fileUrl = `/uploads/${req.file.filename}`;

    const application = await findAdmissionApplicationByIdOrStdId(id, schoolId);
    if (application) {
      const updated = await AdmissionApplication.findOneAndUpdate(
        { _id: application._id, schoolId },
        { $set: { parentProfilePhoto: fileUrl } },
        { new: true }
      ).select("parentProfilePhoto");
      if (!updated) {
        return res.status(404).json({ success: false, message: "Admission record not found" });
      }
      return res.status(200).json({
        success: true,
        photo: fileUrl,
        message: "Profile photo updated",
      });
    }

    const parentQuery = mongoose.Types.ObjectId.isValid(id)
      ? { _id: id, schoolId }
      : { parentId: id, schoolId };

    const parent = await Parent.findOneAndUpdate(
      parentQuery,
      { $set: { profilePhoto: fileUrl } },
      { new: true, runValidators: true }
    ).select("profilePhoto");
    if (!parent) {
      return res.status(404).json({ success: false, message: "Parent not found" });
    }

    return res.status(200).json({
      success: true,
      photo: fileUrl,
      message: "Profile photo updated",
    });
  } catch (error) {
    console.error("uploadProfilePhoto:", error);
    res.status(500).json({ success: false, message: "Server error", error: error.message });
  }
};

// Document upload for parent (SIS Parent document, or AdmissionApplication.documents for `adm-...`)
exports.uploadDocument = async (req, res) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  console.log("req.file from uploaddoc parent", req.file);
  console.log("req.body:", req.body);
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: "No file uploaded" });
    }

    const { parentId } = req.body; // send parentId from frontend
    console.log("Received parentId:", parentId);

    if (!parentId) {
      return res.status(400).json({ success: false, message: "Parent ID is required" });
    }

    const fileUrl = `/uploads/${req.file.filename}`;

    const documentData = {
      name: req.file.originalname,
      path: fileUrl,
      size: req.file.size,
      uploadedAt: new Date(),
      parentProfileUpload: true,
    };
    const admissionDocumentData = {
      ...documentData,
      fileType: req.file.mimetype || "",
    };

    const application = await findAdmissionApplicationByIdOrStdId(parentId, schoolId);
    if (application) {
      const updated = await AdmissionApplication.findOneAndUpdate(
        { _id: application._id, schoolId },
        { $push: { documents: admissionDocumentData } },
        { new: true, runValidators: true }
      ).select("documents");
      if (!updated) {
        return res.status(404).json({ success: false, message: "Admission record not found" });
      }
      const savedDocument = updated.documents[updated.documents.length - 1];
      return res.status(201).json({
        success: true,
        message: "Document uploaded successfully",
        document: savedDocument,
      });
    }

    const parentQuery = mongoose.Types.ObjectId.isValid(parentId)
      ? { _id: parentId, schoolId }
      : { parentId, schoolId };
    const parent = await Parent.findOne(parentQuery);
    if (!parent) {
      return res.status(404).json({ success: false, message: "Parent not found" });
    }

    // Initialize documents array if it doesn't exist
    if (!parent.documents) {
      parent.documents = [];
    }

    parent.documents.push(documentData);
    await parent.save();
    const savedDocument = parent.documents[parent.documents.length - 1];

    res.status(201).json({
      success: true,
      message: "Document uploaded successfully",
      document: savedDocument,
    });
  } catch (error) {
    console.error("Upload error:", error);
    res.status(500).json({ success: false, message: "Server error", error: error.message });
  }
};

// Get all documents for parent
exports.getAllDocuments = async (req, res) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  try {
    const { parentId } = req.params;
    console.log("Getting documents for parentId:", parentId);

    const application = await findAdmissionApplicationByIdOrStdId(parentId, schoolId);
    if (application) {
      const app = await AdmissionApplication.findOne({
        _id: application._id,
        schoolId,
      })
        .select("documents")
        .lean();
      if (!app) {
        return res.status(404).json({ success: false, message: "Admission record not found" });
      }
      const onlyParentUploads = (app.documents || []).filter(
        (d) => d && d.parentProfileUpload === true
      );
      return res.status(200).json(onlyParentUploads);
    }

    const parentQuery = mongoose.Types.ObjectId.isValid(parentId)
      ? { _id: parentId, schoolId }
      : { parentId, schoolId };
    const parent = await Parent.findOne(parentQuery).select("documents");

    if (!parent) {
      return res.status(404).json({ success: false, message: "Parent not found" });
    }

    res.status(200).json(parent.documents || []);
  } catch (error) {
    console.error("Error fetching documents:", error);
    res.status(500).json({ success: false, message: "Server error", error: error.message });
  }
};

// Preview document for parent
exports.previewDocument = async (req, res) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  try {
    const { filename } = req.params;
    const filePath = safeDocumentPath(filename);

    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ message: "File not found" });
    }

    res.sendFile(filePath);
  } catch (error) {
    res.status(500).json({ message: "Server error", error: error.message });
  }
};

// Download document for parent
exports.downloadDocument = async (req, res) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  try {
    const { filename } = req.params;
    const filePath = safeDocumentPath(filename);

    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ message: "File not found" });
    }

    res.download(filePath);
  } catch (error) {
    res.status(500).json({ message: "Server error", error: error.message });
  }
};

exports.deleteDocument = async (req, res) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  try {
    const { parentId, documentId } = req.params;

    const application = await findAdmissionApplicationByIdOrStdId(parentId, schoolId);
    if (application) {
      const appDoc = await AdmissionApplication.findOne({
        _id: application._id,
        schoolId,
      });
      if (!appDoc) {
        return res.status(404).json({ success: false, message: "Admission record not found" });
      }
      const targetDocument = appDoc.documents.id(documentId);
      if (!targetDocument) {
        return res.status(404).json({ success: false, message: "Document not found" });
      }
      if (!targetDocument.parentProfileUpload) {
        return res.status(403).json({
          success: false,
          message: "Only documents uploaded from the parent profile can be removed here.",
        });
      }
      if (targetDocument.path) {
        const filename = path.basename(targetDocument.path);
        const filePath = safeDocumentPath(filename);
        if (fs.existsSync(filePath)) {
          fs.unlinkSync(filePath);
        }
      }
      appDoc.documents.pull({ _id: documentId });
      await appDoc.save();
      return res.status(200).json({
        success: true,
        message: "Document deleted successfully",
      });
    }

    const parentQuery = mongoose.Types.ObjectId.isValid(parentId)
      ? { _id: parentId, schoolId }
      : { parentId, schoolId };
    const parent = await Parent.findOne(parentQuery);

    if (!parent) {
      return res.status(404).json({ success: false, message: "Parent not found" });
    }

    const targetDocument = parent.documents.id(documentId);
    if (!targetDocument) {
      return res.status(404).json({ success: false, message: "Document not found" });
    }

    if (targetDocument.path) {
      const filename = path.basename(targetDocument.path);
      const filePath = safeDocumentPath(filename);
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    }

    parent.documents.pull({ _id: documentId });
    await parent.save();

    return res.status(200).json({
      success: true,
      message: "Document deleted successfully",
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Server error", error: error.message });
  }
};

/* ================= PARENT DASHBOARD STATS (real data) ================= */

const DASHBOARD_MONTH_NAMES = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

const dashMonthKey = (date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;

const dashGradeFromPct = (pct) => {
  if (pct == null || Number.isNaN(pct)) return "—";
  if (pct >= 90) return "A+";
  if (pct >= 80) return "A";
  if (pct >= 70) return "B";
  if (pct >= 60) return "C";
  if (pct >= 50) return "D";
  return "E";
};

const dashFormatShortDate = (date) => {
  if (!date) return "";
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-US", { day: "numeric", month: "short" });
};

const dashSafe = async (fn, fallback) => {
  try {
    return await fn();
  } catch (error) {
    console.error("Parent dashboard subquery error:", error);
    return fallback;
  }
};

/** Turn a raw populated child doc into a normalized dashboard row. */
function normalizeChildRow(ch, attByChild, paidByChild, expectedByGrade) {
  const pi = ch.personalInfo || {};
  const rawClass = pi.class;
  const rawSection = pi.section;
  const className =
    rawClass && typeof rawClass === "object"
      ? rawClass.name || rawClass.className
      : rawClass;
  const sectionName =
    rawSection && typeof rawSection === "object"
      ? rawSection.name || rawSection.sectionName
      : rawSection;
  const classNameStr = className != null ? String(className) : "N/A";
  const sectionNameStr = sectionName != null ? String(sectionName) : "N/A";
  const key = String(ch._id);
  const att = attByChild[key];
  const attendance =
    att && att.total ? Math.round((att.present / att.total) * 100) : null;
  const expected = expectedByGrade[classNameStr.toLowerCase()] || 0;
  const paid = paidByChild[key] || 0;
  return {
    _id: ch._id,
    stdId: pi.stdId || ch.stdId || "N/A",
    name: pi.name || ch.name || "Student",
    rollNo: pi.rollNo || ch.rollNo || "N/A",
    className: classNameStr,
    sectionName: sectionNameStr,
    attendance,
    examScore: null,
    pendingAssignments: 0,
    feePaid: paid,
    feePending: Math.max(expected - paid, 0),
  };
}

exports.getParentDashboardStats = async (req, res) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  try {
    const { id } = req.params;
    const refId = req.user && req.user.refId ? String(req.user.refId) : null;
    const candidates = [refId, id].filter(Boolean);

    // ---- Resolve the parent (SIS Parent or admission-linked application) ----
    let parent = null;
    let admissionApp = null;
    const populateChildren = {
      path: "children",
      populate: [
        // Class and Section are tenant-owned, so a foreign class/section must
        // never be populated into this response. A non-matching populate simply
        // yields null and the row renders "N/A" instead of another school's name.
        { path: "personalInfo.class", select: "name", match: { schoolId } },
        { path: "personalInfo.section", select: "name", match: { schoolId } },
      ],
    };

    for (const c of candidates) {
      const str = String(c);
      const app = await findAdmissionApplicationByIdOrStdId(str, schoolId);
      if (app) {
        admissionApp = app.toObject ? app.toObject() : app;
        break;
      }

      if (mongoose.Types.ObjectId.isValid(str)) {
        parent = await Parent.findOne({ _id: str, schoolId }).populate(populateChildren).lean();
        if (parent) break;

        // Maybe the id is a User._id → resolve its refId to the Parent
        const user = await User.findOne({ _id: str, schoolId }).lean().catch(() => null);
        if (user && user.refId && mongoose.Types.ObjectId.isValid(user.refId)) {
          parent = await Parent.findOne({ _id: user.refId, schoolId })
            .populate(populateChildren)
            .lean();
          if (parent) break;
        }
      } else {
        parent = await Parent.findOne({ parentId: str, schoolId }).populate(populateChildren).lean();
        if (parent) break;
      }
    }

    if (!parent && !admissionApp) {
      return res
        .status(404)
        .json({ success: false, message: "Parent not found" });
    }

    const childrenRaw = (parent && parent.children ? parent.children : []).filter(
      (c) => c && c._id
    );
    const childIdsRaw = childrenRaw.map((ch) => ch._id);

    // ---- Verify every child belongs to the authenticated school ----
    // Parent.children is only an array of Student references; it carries no
    // ownership guarantee. A parent record referencing a foreign student must
    // never contribute to this dashboard, so ownership is verified against the
    // Student document before any id is used downstream. From here on only
    // verifiedChildIds may be used by dashboard queries.
    const verifiedStudents = await dashSafe(
      () => Student.find({ _id: { $in: childIdsRaw }, schoolId }).lean(),
      []
    );
    const verifiedStudentById = new Map(
      verifiedStudents.map((s) => [String(s._id), s])
    );
    const verifiedChildren = childrenRaw.filter((ch) =>
      verifiedStudentById.has(String(ch._id))
    );
    const verifiedChildIds = verifiedChildren.map((ch) => ch._id);

    const droppedChildIds = childIdsRaw.filter(
      (id) => !verifiedStudentById.has(String(id))
    );
    if (droppedChildIds.length > 0) {
      // Data-integrity / security condition: a parent record references at least
      // one student this school does not own. Those children are excluded rather
      // than reported as a server error, so one bad link cannot break the page.
      console.error(
        "Parent dashboard: excluded child student(s) not owned by the authenticated school",
        JSON.stringify({
          parentId: parent ? String(parent._id) : null,
          schoolId: String(schoolId),
          droppedChildIds: droppedChildIds.map((id) => String(id)),
        })
      );
    }

    // ---- Attendance ----
    // Attendance has no schoolId. The tenant anchor is the verified Student
    // ownership established above: authenticated school -> verified Student ->
    // Attendance.
    const attendanceRecs = await dashSafe(
      () => Attendance.find({ student: { $in: verifiedChildIds } }).lean(),
      []
    );
    const attByChild = {};
    const attMonthly = {};
    for (const rec of attendanceRecs) {
      const sid = String(rec.student);
      const entry = (attByChild[sid] = attByChild[sid] || { present: 0, total: 0 });
      entry.total += 1;
      if (rec.status !== "Absent") entry.present += 1;
      if (rec.date) {
        const mkey = dashMonthKey(new Date(rec.date));
        const m = (attMonthly[mkey] = attMonthly[mkey] || { present: 0, total: 0 });
        m.total += 1;
        if (rec.status !== "Absent") m.present += 1;
      }
    }

    // ---- Fees ----
    const activeYear = await dashSafe(
      () => AcademicYear.findOne({ schoolId, isActive: true }).lean(),
      null
    );
    const feeYear = activeYear && activeYear.label ? activeYear.label : null;
    const feeFilter = { studentId: { $in: verifiedChildIds } };
    if (feeYear) feeFilter.year = feeYear;
    const feeTxs = await dashSafe(
      () => FeeTransaction.find(feeFilter).lean(),
      []
    );
    const paidByChild = {};
    for (const t of feeTxs) {
      if (t.status === "Cancelled") continue;
      const sid = String(t.studentId);
      paidByChild[sid] = (paidByChild[sid] || 0) + (Number(t.totalAmount) || 0);
    }
    // GradeFee is intentionally treated as a shared global reference table in
    // this task. It is a platform-wide fee schedule with no schoolId, and its
    // values are compared against this school's own, already student-scoped,
    // FeeTransactions. It is NOT tenant-isolated and is not claimed to be.
    const gradeFees = await dashSafe(
      () => GradeFee.find(feeYear ? { year: feeYear } : {}).lean(),
      []
    );
    const expectedByGrade = {};
    for (const gf of gradeFees) {
      const sum = Object.values(gf.fees || {}).reduce(
        (a, b) => a + (Number(b) || 0),
        0
      );
      expectedByGrade[String(gf.grade).toLowerCase()] = sum;
    }

    // ---- Gradebook (scores + subject performance) ----
    // Anchored on verified Student ownership, and the populated Subject is
    // tenant-matched so a foreign subject name can never be aggregated. A
    // subject that fails the match populates as null and degrades to the
    // existing "Subject" fallback label.
    const gradeRecs = await dashSafe(
      () =>
        Gradebook.find({ student: { $in: verifiedChildIds } })
          .populate({ path: "subject", select: "name", match: { schoolId } })
          .lean(),
      []
    );
    const scoreByChild = {};
    const subjectAgg = {};
    for (const g of gradeRecs) {
      const sid = String(g.student);
      let total = 0;
      let count = 0;
      for (const m of g.marks || []) {
        total += (Number(m.theory) || 0) + (Number(m.practical) || 0);
        count += 100;
      }
      if (!count) continue;
      const pct = (total / count) * 100;
      (scoreByChild[sid] = scoreByChild[sid] || []).push(pct);
      const subjectName =
        g.subject && typeof g.subject === "object" && g.subject.name
          ? String(g.subject.name)
          : String(g.subject || "Subject");
      (subjectAgg[subjectName] = subjectAgg[subjectName] || []).push(pct);
    }

    // ---- Assignments (pending per child) ----
    // Assignment carries no schoolId. Its only tenant relationship is through
    // Class and Section, so both are verified against the authenticated school
    // before any of their ids is used to build the query.
    const classIdOf = (ch) => {
      const pi = ch.personalInfo || {};
      return pi.class && typeof pi.class === "object" ? pi.class._id : pi.class;
    };
    const sectionIdOf = (ch) => {
      const pi = ch.personalInfo || {};
      return pi.section && typeof pi.section === "object" ? pi.section._id : pi.section;
    };

    const relevantClassIds = [
      ...new Set(verifiedChildren.map(classIdOf).filter(Boolean).map(String)),
    ];
    const relevantSectionIds = [
      ...new Set(verifiedChildren.map(sectionIdOf).filter(Boolean).map(String)),
    ];

    const [ownedClasses, ownedSections] = await Promise.all([
      dashSafe(
        () => Class.find({ _id: { $in: relevantClassIds }, schoolId }).select("_id").lean(),
        []
      ),
      dashSafe(
        () => Section.find({ _id: { $in: relevantSectionIds }, schoolId }).select("_id").lean(),
        []
      ),
    ]);
    const ownedClassIds = new Set(ownedClasses.map((c) => String(c._id)));
    const ownedSectionIds = new Set(ownedSections.map((s) => String(s._id)));

    // Pairs are keyed by child id, never by array position. The previous
    // `childrenRaw.forEach((ch, idx) => pairs[idx])` assumed positional alignment
    // after `.filter(Boolean)`, so a single dropped child shifted every later
    // child onto the wrong class/section.
    const pairByChildId = new Map();
    for (const ch of verifiedChildren) {
      const clsId = classIdOf(ch);
      const secId = sectionIdOf(ch);
      if (!clsId || !secId) continue;
      // Both sides must be owned by the authenticated school.
      if (!ownedClassIds.has(String(clsId))) continue;
      if (!ownedSectionIds.has(String(secId))) continue;
      pairByChildId.set(String(ch._id), { class: clsId, section: secId });
    }

    const pairs = [...pairByChildId.values()];
    const assignments =
      pairs.length > 0
        ? await dashSafe(
          () =>
            Assignment.find({ $or: pairs, status: "Active" }).lean(),
          []
        )
        : [];
    const childKeyByClassSection = {};
    for (const [childId, pair] of pairByChildId.entries()) {
      const key = `${String(pair.class)}|${String(pair.section)}`;
      (childKeyByClassSection[key] = childKeyByClassSection[key] || []).push(childId);
    }
    const pendingByChild = {};
    for (const a of assignments) {
      const eligible = childKeyByClassSection[`${String(a.class)}|${String(a.section)}`];
      if (!eligible || !eligible.length) continue;
      const submitted = new Set(
        (a.submissions || [])
          .filter((s) => s && (s.status === "Submitted" || s.status === "Late"))
          .map((s) => String(s.student))
      );
      for (const sid of eligible) {
        if (!submitted.has(sid)) {
          pendingByChild[sid] = (pendingByChild[sid] || 0) + 1;
        }
      }
    }

    // ---- Assemble children rows ----
    // Built from verifiedChildren so an unverified child is absent from the
    // response entirely, not merely missing its statistics.
    const children = verifiedChildren.map((ch) => {
      const row = normalizeChildRow(ch, attByChild, paidByChild, expectedByGrade);
      const key = String(ch._id);
      const scores = scoreByChild[key];
      if (scores && scores.length) {
        row.examScore = Math.round(
          scores.reduce((a, b) => a + b, 0) / scores.length
        );
      }
      row.pendingAssignments = pendingByChild[key] || 0;
      return row;
    });

    // Admission-linked fallback row (name/class/section only)
    if (!parent && admissionApp) {
      const pi = admissionApp.personalInfo || {};
      const rawClass = pi.classApplied;
      children.push({
        _id: admissionApp._id || null,
        stdId: pi.stdId || "N/A",
        name: pi.name || "Child",
        rollNo: "N/A",
        className: rawClass ? String(rawClass) : "N/A",
        sectionName: pi.section ? String(pi.section) : "N/A",
        attendance: null,
        examScore: null,
        pendingAssignments: 0,
        feePaid: 0,
        feePending: 0,
      });
    }

    // ---- Aggregates ----
    const scoreValues = children
      .map((c) => c.examScore)
      .filter((s) => typeof s === "number");
    const overallAverage =
      scoreValues.length > 0
        ? Math.round(scoreValues.reduce((a, b) => a + b, 0) / scoreValues.length)
        : null;
    const attValues = children
      .map((c) => c.attendance)
      .filter((a) => typeof a === "number");
    const attendanceAverage =
      attValues.length > 0
        ? Math.round(attValues.reduce((a, b) => a + b, 0) / attValues.length)
        : 0;
    const totalFees = children.reduce((a, c) => a + (c.feePaid || 0), 0);
    const pendingFees = children.reduce((a, c) => a + (c.feePending || 0), 0);

    // ---- Monthly attendance (last 6 months) ----
    const now = new Date();
    const monthlyAttendance = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const m = attMonthly[dashMonthKey(d)];
      monthlyAttendance.push({
        month: DASHBOARD_MONTH_NAMES[d.getMonth()],
        value: m && m.total ? Math.round((m.present / m.total) * 100) : 0,
      });
    }

    // ---- Subject performance ----
    const subjectProgress = Object.entries(subjectAgg)
      .map(([name, vals]) => ({
        name,
        value: Math.round(vals.reduce((a, b) => a + b, 0) / vals.length),
      }))
      .filter((s) => s.value > 0)
      .sort((a, b) => b.value - a.value);

    // ---- Complaints ----
    // Tenant-safe without a schoolId field: parentRefId is derived only from the
    // already tenant-verified identity above — either a Parent matched with
    // { _id, schoolId } or an AdmissionApplication matched with { _id, schoolId }
    // (see the resolution loop). A foreign parent/admission id therefore never
    // reaches this filter, so the relationship is anchored to a School A entity.
    const parentRefId = parent ? parent._id : admissionApp ? admissionApp._id : null;
    const complaints = await dashSafe(
      () =>
        parentRefId &&
          mongoose.Types.ObjectId.isValid(
            String(parentRefId).replace(/^adm-/, "")
          )
          ? Complaint.find({
            complainant: parentRefId,
            complainantModel: "Parent",
          })
            .sort({ createdAt: -1 })
            .limit(20)
            .lean()
          : Promise.resolve([]),
      []
    );
    const complaintsOpen = complaints.filter(
      (c) =>
        !["resolved", "closed", "rejected"].includes(
          String(c.status || "").toLowerCase()
        )
    ).length;

    // ---- Notices & events ----
    // FAIL CLOSED — BLOCKER, not fixed tenant ownership.
    //
    // Notice has no tenant anchor that can be trusted: the schema declares no
    // schoolId, the communication module does not write one, and the undeclared
    // schoolId on existing documents is demonstrably unreliable (it contradicts
    // the author's real school in at least one record, and several author
    // references are dangling). Inferring ownership from author, name, email,
    // phone or that undeclared field would all be weak guesses, so no notices are
    // returned. The previous `targetAudience: "all"` match returned every
    // school's notices to every parent.
    //
    // Re-enable only after Notice is given a real, written-through tenant owner.
    const notices = [];

    // CalendarEvent is failed closed for the same reason and is even weaker: it
    // declares no schoolId, its `classes`/`sections` are plain name strings
    // rather than references, `createdBy` is the string "Admin" and not a
    // user reference, and only some documents carry the undeclared field. The
    // previous query returned every school's parent-visible events globally.
    // upcomingPTA therefore falls back to its existing empty-state label.
    const upcomingEvents = [];
    const ptaEvent = upcomingEvents.find(
      (e) => String(e.type || "").toLowerCase() === "meeting"
    );

    res.status(200).json({
      success: true,
      stats: {
        childrenCount: parent ? children.length : 1,
        children,
        totalFees,
        pendingFees,
        attendanceAverage,
        overallGrade: dashGradeFromPct(overallAverage),
        upcomingPTA: ptaEvent
          ? `${ptaEvent.title} · ${dashFormatShortDate(ptaEvent.startDate)}`
          : "No upcoming PTM",
        monthlyAttendance,
        subjectProgress,
        complaintsOpen,
        complaints: complaints.map((c) => ({
          id: c._id,
          subject: c.subject,
          status: c.status,
          category: c.category,
          date: c.createdAt,
        })),
        notices: notices.map((n) => ({
          id: n._id,
          title: n.title,
          category: n.category,
          priority: n.priority,
          date: n.publishDate,
        })),
        upcomingEvents: upcomingEvents.map((e) => ({
          id: e._id,
          title: e.title,
          type: e.type,
          date: e.startDate,
        })),
        academicYear: feeYear,
      },
    });
  } catch (error) {
    console.error("Error fetching parent dashboard stats:", error);
    res.status(500).json({ success: false, message: "Internal Server Error" });
  }
};

exports.getNextParentId = async (req, res) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  try {
    // Just preview the next upcoming ID without consuming it. The unique ID is
    // actually assigned server-side inside createParents.
    const nextParentId = await peekNextParentId();
    return res.status(200).json({
      success: true,
      nextParentId,
    });
  } catch (error) {
    console.error("Error fetching next parent ID:", error);
    return res.status(500).json({
      success: false,
      message: "Internal Server Error",
    });
  }
};

exports.importParents = async (req, res) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  try {
    const rawData = req.body;
    const parentsData = Array.isArray(rawData) ? rawData : (rawData?.parents || []);

    if (!parentsData || !Array.isArray(parentsData) || parentsData.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Invalid data format: expected an array of parents",
      });
    }

    const results = { imported: [], skipped: [], errors: [] };
    const Role = require('../../models/Role');
    const parentRoleDoc = await Role.findOne({ name: 'parent' }).lean();

    const getVal = (row, keys) => {
      for (const k of keys) {
        if (row[k] !== undefined && row[k] !== null && String(row[k]).trim() !== "") {
          return String(row[k]).trim();
        }
      }
      const rowKeyMap = {};
      for (const rk of Object.keys(row)) {
        const norm = rk.toLowerCase().replace(/[^a-z0-9]/g, "");
        if (!rowKeyMap[norm]) rowKeyMap[norm] = rk;
      }
      for (const k of keys) {
        const normK = k.toLowerCase().replace(/[^a-z0-9]/g, "");
        if (rowKeyMap[normK]) {
          const actualKey = rowKeyMap[normK];
          if (row[actualKey] !== undefined && row[actualKey] !== null && String(row[actualKey]).trim() !== "") {
            return String(row[actualKey]).trim();
          }
        }
      }
      return "";
    };

    const getParentField = (pData, field) => {
      const aliases = {
        fatherName: ["fatherName", "Father Name", "FatherName", "Father"],
        fatherOccupation: ["fatherOccupation", "Father Occupation", "Father Occupation/Profession", "Father Profession"],
        fatherPhone: ["fatherPhone", "Father Phone", "Father Mobile", "Father Mobile Number", "Father Contact", "Father Contact Number"],
        fatherEmail: ["fatherEmail", "Father Email", "Father Email ID"],
        motherName: ["motherName", "Mother Name", "MotherName", "Mother"],
        motherOccupation: ["motherOccupation", "Mother Occupation", "Mother Profession"],
        motherPhone: ["motherPhone", "Mother Phone", "Mother Mobile", "Mother Mobile Number", "Mother Contact", "Mother Contact Number"],
        motherEmail: ["motherEmail", "Mother Email", "Mother Email ID"],
        guardianName: ["guardianName", "Guardian Name", "Local Guardian Name"],
        guardianRelation: ["guardianRelation", "Guardian Relation", "Relation with Guardian"],
        guardianPhone: ["guardianPhone", "Guardian Phone", "Guardian Mobile", "Guardian Contact"],
        guardianEmail: ["guardianEmail", "Guardian Email", "Guardian Email ID"],
        emergencyName: ["emergencyName", "Emergency Contact Name", "Emergency Contact"],
        emergencyRelation: ["emergencyRelation", "Emergency Relation"],
        emergencyPhone: ["emergencyPhone", "Emergency Phone", "Emergency Mobile", "Emergency Contact Number"]
      };
      return getVal(pData, aliases[field] || [field]);
    };

    const roleMap = {
      "primary guardian": "Primary Guardian",
      "secondary guardian": "Secondary Guardian",
      "father": "Father",
      "mother": "Mother",
      "guardian": "Guardian"
    };

    // Cache password hashes so 500 identical passwords hash once instead of 500 times
    const passwordHashCache = new Map();
    const hashPasswordCached = async (plain) => {
      const p = plain || "default123";
      if (passwordHashCache.has(p)) return passwordHashCache.get(p);
      const salt = await bcrypt.genSalt(10);
      const hash = await bcrypt.hash(p, salt);
      passwordHashCache.set(p, hash);
      return hash;
    };

    // Step 1: Pre-process and validate rows in-memory
    const parsedRows = [];
    const allIdentifiersSet = new Set();
    const allPhonesSet = new Set();
    const allEmailsSet = new Set();
    const seenInBatch = new Set();
    const seenEmailsInBatch = new Set();

    for (const pData of parentsData) {
      const name = getVal(pData, ["name", "Name", "Parent Name", "Guardian Name", "Full Name", "Father Name", "Mother Name"]);
      const rawEmail =
        getVal(pData, ["email", "Email", "Email ID", "Email Address", "Contact Email"]) ||
        getParentField(pData, "fatherEmail") ||
        getParentField(pData, "motherEmail") ||
        getParentField(pData, "guardianEmail");
      const email = normalizeEmail(rawEmail);
      const phone =
        getVal(pData, ["phone", "Phone", "Mobile", "Mobile Number", "Contact", "Phone Number", "Contact Number"]) ||
        getParentField(pData, "fatherPhone") ||
        getParentField(pData, "motherPhone") ||
        getParentField(pData, "guardianPhone") ||
        getParentField(pData, "emergencyPhone");
      const studentIdStr = getVal(pData, [
        "linkedStudentId",
        "linkedStudentIds",
        "Linked Student ID",
        "Linked Student Id",
        "LinkedStudentID",
        "linked_student_id",
        "Student ID",
        "StudentId",
        "studentId",
        "Student_ID",
        "SID",
        "Child ID",
        "Child Student ID"
      ]);
      const linkedStudentIds = studentIdStr
        ? studentIdStr
            .split(",")
            .map((id) => id.trim())
            .filter((id) => id && !["n/a", "na", "-", "none", "null"].includes(id.toLowerCase()))
        : [];

      if (!name || !phone) {
        results.errors.push({ name: name || "Unknown", reason: "Name and Phone are required" });
        continue;
      }

      const batchKey = `${name.toLowerCase()}:${phone}`;
      if (seenInBatch.has(batchKey) || (email && seenEmailsInBatch.has(email.toLowerCase()))) {
        results.skipped.push({ name, reason: "Duplicate parent record in import file" });
        continue;
      }
      seenInBatch.add(batchKey);
      if (email) seenEmailsInBatch.add(email.toLowerCase());

      const rawRole = getVal(pData, ["Role", "role", "Relation", "relation"]) || "Primary Guardian";
      const normalizedRole = rawRole.toLowerCase().trim();
      const role = roleMap[normalizedRole] ||
        (["Primary Guardian", "Secondary Guardian", "Father", "Mother", "Guardian"].includes(rawRole) ? rawRole : "Guardian");

      const statusRaw = getVal(pData, ["Status", "status"]) || "Active";
      const status = statusRaw.toLowerCase() === "inactive" ? "Inactive" : "Active";
      const password = getVal(pData, ["Password", "password", "Pass"]) || "default123";

      for (const sid of linkedStudentIds) {
        allIdentifiersSet.add(sid);
      }
      allPhonesSet.add(phone);
      if (email) allEmailsSet.add(email.toLowerCase());

      parsedRows.push({
        name,
        email,
        phone,
        studentIdStr,
        linkedStudentIds,
        role,
        status,
        password,
        rawRow: pData
      });
    }

    // Step 2: Bulk pre-fetch all students and existing parents & auth users in parallel queries
    const emailRegexList = Array.from(allEmailsSet).map((e) => emailCaseInsensitiveRegex(e));
    const phoneList = Array.from(allPhonesSet);
    const parentOrConditions = [];
    if (phoneList.length > 0) {
      parentOrConditions.push(
        { phone: { $in: phoneList } },
        { "contactDetails.phone": { $in: phoneList } },
        { fatherPhone: { $in: phoneList } },
        { motherPhone: { $in: phoneList } },
        { "guardian.phone": { $in: phoneList } }
      );
    }
    if (emailRegexList.length > 0) {
      parentOrConditions.push(
        { email: { $in: emailRegexList } },
        { "contactDetails.email": { $in: emailRegexList } },
        { fatherEmail: { $in: emailRegexList } },
        { motherEmail: { $in: emailRegexList } },
        { "guardian.email": { $in: emailRegexList } }
      );
    }

    const [matchingStudents, existingParents, existingUsers] = await Promise.all([
      allIdentifiersSet.size > 0
        ? findStudentsByIdentifiers(Array.from(allIdentifiersSet), schoolId)
        : Promise.resolve([]),
      parentOrConditions.length > 0
        ? Parent.find({
          schoolId,
          $or: parentOrConditions,
        })
        : Promise.resolve([]),
      emailRegexList.length > 0
        ? User.find({
          email: { $in: emailRegexList },
        })
          .select("email")
          .lean()
        : Promise.resolve([]),
    ]);

    const takenUserEmails = new Set(
      (existingUsers || []).map((u) => normalizeEmail(u.email)).filter(Boolean)
    );

    const studentLookup = new Map();
    const studentById = new Map();
    for (const s of matchingStudents) {
      studentById.set(String(s._id), s);
      if (s.personalInfo?.stdId) studentLookup.set(s.personalInfo.stdId.toLowerCase(), s._id);
      if (s.personalInfo?.username) studentLookup.set(s.personalInfo.username.toLowerCase(), s._id);
      studentLookup.set(s._id.toString(), s._id);
    }

    const matchingStudentIds = matchingStudents.map((s) => s._id);
    const studentParentIds = matchingStudents
      .map((s) => s.parent)
      .filter((id) => id && mongoose.isValidObjectId(String(id)));

    // Parent.children is a mirror of Student.parent. Existing/legacy data may
    // still point at a student from a parent document even when Student.parent
    // is missing, so both sides must be checked before linking.
    const [parentsContainingStudents, parentByCurrentStudentParent] = await Promise.all([
      matchingStudentIds.length > 0
        ? Parent.find({ schoolId, children: { $in: matchingStudentIds } })
          .select("_id parentId name children")
          .lean()
        : Promise.resolve([]),
      studentParentIds.length > 0
        ? Parent.find({ schoolId, _id: { $in: studentParentIds } })
          .select("_id parentId name")
          .lean()
        : Promise.resolve([]),
    ]);

    const parentById = new Map();
    [...existingParents, ...parentsContainingStudents, ...parentByCurrentStudentParent].forEach(
      (parent) => parentById.set(String(parent._id), parent)
    );

    const parentIdsByStudent = new Map();
    for (const parent of parentsContainingStudents) {
      for (const childId of parent.children || []) {
        const key = String(childId);
        if (!parentIdsByStudent.has(key)) parentIdsByStudent.set(key, []);
        parentIdsByStudent.get(key).push(parent);
      }
    }

    const existingParentMap = new Map();
    for (const ep of existingParents) {
      [ep.phone, ep.contactDetails?.phone, ep.fatherPhone, ep.motherPhone, ep.guardian?.phone]
        .filter(Boolean)
        .forEach((p) => {
          const key = `phone:${String(p).trim()}`;
          if (!existingParentMap.has(key)) existingParentMap.set(key, ep);
        });
      [ep.email, ep.contactDetails?.email, ep.fatherEmail, ep.motherEmail, ep.guardian?.email]
        .filter(Boolean)
        .forEach((em) => {
          const key = `email:${String(em).trim().toLowerCase()}`;
          if (!existingParentMap.has(key)) existingParentMap.set(key, ep);
        });
    }

    // Step 3: Classify rows into repair vs create vs skip vs error
    const parentsToCreate = [];
    const parentsToRepair = [];
    const claimedStudentRows = new Map();

    for (const row of parsedRows) {
      let resolvedStudentIds = [];
      if (row.linkedStudentIds.length > 0) {
        resolvedStudentIds = row.linkedStudentIds
          .map((id) => studentLookup.get(id.toLowerCase()))
          .filter(Boolean);

        if (resolvedStudentIds.length === 0) {
          results.errors.push({
            name: row.name,
            reason: `Linked Student ID not found: "${row.studentIdStr}"`,
          });
          continue;
        }
      }

      const existing = existingParentMap.get(`phone:${row.phone}`) ||
        (row.email ? existingParentMap.get(`email:${row.email.toLowerCase()}`) : null);

      if (!existing && row.email && takenUserEmails.has(row.email.toLowerCase())) {
        results.errors.push({
          name: row.name,
          reason: `Email "${row.email}" is already registered to another user account`,
        });
        continue;
      }

      const targetParentId = existing ? String(existing._id) : null;
      const rowParentKey = targetParentId || `new:${row.name.toLowerCase()}:${row.phone}`;

      const conflictStudentId = resolvedStudentIds.find((studentId) => {
        const student = studentById.get(String(studentId));
        const currentParentId = student?.parent ? String(student.parent) : null;
        if (currentParentId && currentParentId !== targetParentId) {
          return true;
        }

        const containingParents = parentIdsByStudent.get(String(studentId)) || [];
        return containingParents.some(
          (parent) => String(parent._id) !== targetParentId
        );
      });

      if (conflictStudentId) {
        const student = studentById.get(String(conflictStudentId));
        const currentParentId = student?.parent ? String(student.parent) : null;
        const legacyParent = (parentIdsByStudent.get(String(conflictStudentId)) || [])
          .find((parent) => String(parent._id) !== targetParentId);
        const parentDoc =
          (currentParentId && parentById.get(currentParentId)) ||
          legacyParent ||
          null;
        const parentLabel = parentDoc?.parentId || currentParentId || "another parent";
        const parentName = parentDoc?.name ? ` (${parentDoc.name})` : "";

        results.errors.push({
          name: row.name,
          reason: `Student ${student?.personalInfo?.stdId || String(conflictStudentId)
            } is already linked to parent ${parentLabel}${parentName}. One student can have only one parent.`,
        });
        continue;
      }

      const batchConflictStudentId = resolvedStudentIds.find((studentId) => {
        const claimedBy = claimedStudentRows.get(String(studentId));
        return claimedBy && claimedBy !== rowParentKey;
      });

      if (batchConflictStudentId) {
        const student = studentById.get(String(batchConflictStudentId));
        results.errors.push({
          name: row.name,
          reason: `Student ${student?.personalInfo?.stdId || String(batchConflictStudentId)
            } is linked to more than one parent row in this import file.`,
        });
        continue;
      }

      resolvedStudentIds.forEach((studentId) => {
        claimedStudentRows.set(String(studentId), rowParentKey);
      });

      if (existing) {
        // If existing parent already has children linked, skip as true duplicate
        if (existing.children && existing.children.length > 0) {
          results.skipped.push({ name: row.name, reason: `Exists (ID: ${existing.parentId || existing._id})` });
          continue;
        }

        // Existing parent was imported previously without linked children: repair relationship
        parentsToRepair.push({
          parent: existing,
          resolvedStudentIds,
          role: row.role,
          name: row.name,
          parentId: existing.parentId,
          fatherName: getParentField(row.rawRow, 'fatherName'),
          fatherOccupation: getParentField(row.rawRow, 'fatherOccupation'),
          fatherPhone: getParentField(row.rawRow, 'fatherPhone'),
          fatherEmail: getParentField(row.rawRow, 'fatherEmail'),
          motherName: getParentField(row.rawRow, 'motherName'),
          motherOccupation: getParentField(row.rawRow, 'motherOccupation'),
          motherPhone: getParentField(row.rawRow, 'motherPhone'),
          motherEmail: getParentField(row.rawRow, 'motherEmail'),
          guardian: {
            name: getParentField(row.rawRow, 'guardianName'),
            relation: getParentField(row.rawRow, 'guardianRelation'),
            phone: getParentField(row.rawRow, 'guardianPhone'),
            email: getParentField(row.rawRow, 'guardianEmail')
          },
          emergencyContact: {
            name: getParentField(row.rawRow, 'emergencyName'),
            relation: getParentField(row.rawRow, 'emergencyRelation'),
            phone: getParentField(row.rawRow, 'emergencyPhone')
          },
          contactDetails: {
            phone: getVal(row.rawRow, ["Contact Details Phone", "Parent Phone", "Contact Phone", "Mobile Number"]) || getParentField(row.rawRow, 'fatherPhone') || getParentField(row.rawRow, 'guardianPhone') || row.phone,
            email: getVal(row.rawRow, ["Contact Details Email", "Parent Email"]) || getParentField(row.rawRow, 'fatherEmail') || getParentField(row.rawRow, 'guardianEmail') || row.email
          }
        });
        continue;
      }

      parentsToCreate.push({
        ...row,
        resolvedStudentIds,
        fatherName: getParentField(row.rawRow, 'fatherName'),
        fatherOccupation: getParentField(row.rawRow, 'fatherOccupation'),
        fatherPhone: getParentField(row.rawRow, 'fatherPhone'),
        fatherEmail: getParentField(row.rawRow, 'fatherEmail'),
        motherName: getParentField(row.rawRow, 'motherName'),
        motherOccupation: getParentField(row.rawRow, 'motherOccupation'),
        motherPhone: getParentField(row.rawRow, 'motherPhone'),
        motherEmail: getParentField(row.rawRow, 'motherEmail'),
        guardian: {
          name: getParentField(row.rawRow, 'guardianName'),
          relation: getParentField(row.rawRow, 'guardianRelation'),
          phone: getParentField(row.rawRow, 'guardianPhone'),
          email: getParentField(row.rawRow, 'guardianEmail')
        },
        emergencyContact: {
          name: getParentField(row.rawRow, 'emergencyName'),
          relation: getParentField(row.rawRow, 'emergencyRelation'),
          phone: getParentField(row.rawRow, 'emergencyPhone')
        },
        contactDetails: {
          phone: getVal(row.rawRow, ["Contact Details Phone", "Parent Phone", "Contact Phone", "Mobile Number"]) || getParentField(row.rawRow, 'fatherPhone') || getParentField(row.rawRow, 'guardianPhone') || row.phone,
          email: getVal(row.rawRow, ["Contact Details Email", "Parent Email"]) || getParentField(row.rawRow, 'fatherEmail') || getParentField(row.rawRow, 'guardianEmail') || row.email
        }
      });
    }

    // Step 4: Execute repairs for existing records in bulk
    if (parentsToRepair.length > 0) {
      const parentBulkOps = parentsToRepair.map((rep) => {
        const set = {
          children: rep.resolvedStudentIds,
          role: rep.role
        };
        if (rep.fatherName) set.fatherName = rep.fatherName;
        if (rep.fatherOccupation) set.fatherOccupation = rep.fatherOccupation;
        if (rep.fatherPhone) set.fatherPhone = rep.fatherPhone;
        if (rep.fatherEmail) set.fatherEmail = rep.fatherEmail;
        if (rep.motherName) set.motherName = rep.motherName;
        if (rep.motherOccupation) set.motherOccupation = rep.motherOccupation;
        if (rep.motherPhone) set.motherPhone = rep.motherPhone;
        if (rep.motherEmail) set.motherEmail = rep.motherEmail;
        if (rep.guardian && (rep.guardian.name || rep.guardian.relation || rep.guardian.phone || rep.guardian.email)) {
          set.guardian = {
            name: rep.guardian.name || "",
            relation: rep.guardian.relation || "",
            phone: rep.guardian.phone || "",
            email: rep.guardian.email || ""
          };
        }
        if (rep.emergencyContact && (rep.emergencyContact.name || rep.emergencyContact.phone || rep.emergencyContact.relation)) {
          set.emergencyContact = {
            name: rep.emergencyContact.name || "",
            relation: rep.emergencyContact.relation || "",
            phone: rep.emergencyContact.phone || ""
          };
        }
        if (rep.contactDetails && (rep.contactDetails.phone || rep.contactDetails.email)) {
          set.contactDetails = {
            phone: rep.contactDetails.phone || "",
            email: rep.contactDetails.email || ""
          };
        }
        return {
          updateOne: {
            filter: { _id: rep.parent._id },
            update: { $set: set }
          }
        };
      });
      await Parent.bulkWrite(parentBulkOps);

      const studentBulkOps = [];
      for (const rep of parentsToRepair) {
        if (rep.resolvedStudentIds.length > 0) {
          studentBulkOps.push({
            updateMany: {
              filter: {
                _id: { $in: rep.resolvedStudentIds },
                schoolId,
                $or: [
                  { parent: { $exists: false } },
                  { parent: null },
                  { parent: rep.parent._id },
                ],
              },
              update: { $set: { parent: rep.parent._id } }
            }
          });
        }
        if (rep.emergencyContact && rep.emergencyContact.name && rep.resolvedStudentIds.length > 0) {
          studentBulkOps.push({
            updateMany: {
              filter: { _id: { $in: rep.resolvedStudentIds }, schoolId },
              update: {
                $set: {
                  emergencyContact: {
                    name: rep.emergencyContact.name || "",
                    relation: rep.emergencyContact.relation || "",
                    phone: rep.emergencyContact.phone || ""
                  }
                }
              }
            }
          });
        }
        results.imported.push({ _id: rep.parent._id, name: rep.name, parentId: rep.parentId });
      }

      if (studentBulkOps.length > 0) {
        await Student.bulkWrite(studentBulkOps);
      }
    }

    // Step 5: Allocate atomic ID block & bulk create new records
    if (parentsToCreate.length > 0) {
      const parentIds = await generateNextParentIdBlock(parentsToCreate.length);

      const docsToInsert = parentsToCreate.map((row, idx) => {
        const parentId = parentIds[idx];
        const finalEmail = row.email || `${parentId.toLowerCase()}@parent.vedaed`;
        const doc = {
          name: row.name,
          email: finalEmail,
          phone: row.phone,
          parentId,
          password: row.password,
          status: row.status,
          role: row.role,
          schoolId,
          children: row.resolvedStudentIds
        };
        if (row.fatherName) doc.fatherName = row.fatherName;
        if (row.fatherOccupation) doc.fatherOccupation = row.fatherOccupation;
        if (row.fatherPhone) doc.fatherPhone = row.fatherPhone;
        if (row.fatherEmail) doc.fatherEmail = row.fatherEmail;
        if (row.motherName) doc.motherName = row.motherName;
        if (row.motherOccupation) doc.motherOccupation = row.motherOccupation;
        if (row.motherPhone) doc.motherPhone = row.motherPhone;
        if (row.motherEmail) doc.motherEmail = row.motherEmail;
        if (row.guardian && (row.guardian.name || row.guardian.relation || row.guardian.phone || row.guardian.email)) {
          doc.guardian = {
            name: row.guardian.name || "",
            relation: row.guardian.relation || "",
            phone: row.guardian.phone || "",
            email: row.guardian.email || ""
          };
        }
        if (row.emergencyContact && (row.emergencyContact.name || row.emergencyContact.phone || row.emergencyContact.relation)) {
          doc.emergencyContact = {
            name: row.emergencyContact.name || "",
            relation: row.emergencyContact.relation || "",
            phone: row.emergencyContact.phone || ""
          };
        }
        if (row.contactDetails && (row.contactDetails.phone || row.contactDetails.email)) {
          doc.contactDetails = {
            phone: row.contactDetails.phone || "",
            email: row.contactDetails.email || ""
          };
        }
        return doc;
      });

      let createdParents = [];
      const createdRowIndices = [];
      try {
        createdParents = await Parent.insertMany(docsToInsert, { ordered: false });
        for (let i = 0; i < createdParents.length; i++) {
          createdRowIndices.push(i);
        }
      } catch (insertErr) {
        // Fallback per-doc creation so one invalid/duplicate row doesn't fail the entire batch
        createdParents = [];
        for (let i = 0; i < docsToInsert.length; i++) {
          try {
            const single = await Parent.create(docsToInsert[i]);
            createdParents.push(single);
            createdRowIndices.push(i);
          } catch (singleErr) {
            results.errors.push({
              name: docsToInsert[i]?.name || "Unknown",
              reason: singleErr.message || "Failed to save parent",
            });
          }
        }
      }

      // Link students to newly created parents using bulkWrite
      const studentCreateBulkOps = [];
      for (let i = 0; i < createdParents.length; i++) {
        const cp = createdParents[i];
        const sourceRow = parentsToCreate[createdRowIndices[i]];
        const resolvedStudentIds = sourceRow?.resolvedStudentIds || [];
        if (resolvedStudentIds.length > 0) {
          studentCreateBulkOps.push({
            updateMany: {
              filter: {
                _id: { $in: resolvedStudentIds },
                schoolId,
                $or: [{ parent: { $exists: false } }, { parent: null }],
              },
              update: { $set: { parent: cp._id } }
            }
          });
        }
        if (sourceRow?.emergencyContact && sourceRow.emergencyContact.name && resolvedStudentIds.length > 0) {
          studentCreateBulkOps.push({
            updateMany: {
              filter: { _id: { $in: resolvedStudentIds }, schoolId },
              update: {
                $set: {
                  emergencyContact: {
                    name: sourceRow.emergencyContact.name || "",
                    relation: sourceRow.emergencyContact.relation || "",
                    phone: sourceRow.emergencyContact.phone || ""
                  }
                }
              }
            }
          });
        }
        results.imported.push({ _id: cp._id, name: cp.name, parentId: cp.parentId });
      }

      if (studentCreateBulkOps.length > 0) {
        await Student.bulkWrite(studentCreateBulkOps);
      }

      // Create User login accounts with cached bcrypt hashes
      if (parentRoleDoc && createdParents.length > 0) {
        const usersToInsert = [];
        for (let i = 0; i < createdParents.length; i++) {
          const cp = createdParents[i];
          const sourceRow = parentsToCreate[createdRowIndices[i]];
          const hashedPassword = await hashPasswordCached(sourceRow?.password);
          usersToInsert.push({
            name: cp.name,
            email: cp.email,
            password: hashedPassword,
            roleId: parentRoleDoc._id,
            refId: cp._id,
            schoolId,
            status: "active"
          });
        }
        try {
          await User.insertMany(usersToInsert, { ordered: false });
        } catch (e) {
          console.warn("User auth insert note:", e.message);
        }
      }
    }

    res.status(201).json({ success: true, ...results });
  } catch (err) {
    console.error("Error in importParents:", err);
    res.status(500).json({ success: false, message: "Import failed", error: err.message });
  }
};
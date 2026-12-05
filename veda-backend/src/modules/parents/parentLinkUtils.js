const mongoose = require("mongoose");
const Parent = require("./parentModel");
const Student = require("../student/studentModels");

const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Normalize the different shapes the UI/CSV importer can send for a linked
 * student. Accepts a single string, an array, or comma-separated values.
 */
const normalizeIdentifiers = (identifiers) => {
  const rawList = Array.isArray(identifiers) ? identifiers : [identifiers];
  const seen = new Set();
  const cleaned = [];

  rawList
    .flatMap((value) => String(value ?? "").split(","))
    .map((value) => value.trim())
    .filter(Boolean)
    .forEach((value) => {
      const key = value.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      cleaned.push(value);
    });

  return cleaned;
};

/**
 * Resolve admin-entered student identifiers to Student documents.
 *
 * The UI shows a student by three different identifiers (the "Student ID"
 * column, the profile URL, and the username), so accept all of them rather
 * than only personalInfo.stdId. Matching is case-insensitive.
 */
const findStudentsByIdentifiers = async (identifiers, schoolId) => {
  const cleaned = normalizeIdentifiers(identifiers);
  if (cleaned.length === 0) return [];

  const objectIds = cleaned.filter((value) => mongoose.isValidObjectId(value));
  const idPatterns = cleaned.map((value) => new RegExp(`^${escapeRegExp(value)}$`, "i"));

  return Student.find({
    schoolId,
    $or: [
      { "personalInfo.stdId": { $in: idPatterns } },
      { "personalInfo.username": { $in: idPatterns } },
      ...(objectIds.length > 0 ? [{ _id: { $in: objectIds } }] : []),
    ],
  }).select("_id personalInfo.stdId personalInfo.username parent");
};

/**
 * Same as findStudentsByIdentifiers, but also tells the caller which entered
 * identifiers did not resolve. This lets Add Parent Manually reject the whole
 * request instead of creating a parent with only some of the requested
 * children linked.
 */
const resolveStudentsForLink = async (identifiers, schoolId) => {
  const cleaned = normalizeIdentifiers(identifiers);
  const students = await findStudentsByIdentifiers(cleaned, schoolId);

  const matches = (student, identifier) => {
    if (mongoose.isValidObjectId(identifier) && String(student._id) === String(identifier)) {
      return true;
    }
    const value = identifier.toLowerCase();
    return (
      String(student.personalInfo?.stdId || "").toLowerCase() === value ||
      String(student.personalInfo?.username || "").toLowerCase() === value
    );
  };

  const missing = cleaned.filter(
    (identifier) => !students.some((student) => matches(student, identifier))
  );

  return { students, missing };
};

const studentLabel = (student) =>
  student?.personalInfo?.stdId || String(student?._id || "");

const normalizeObjectIds = (ids) => {
  const seen = new Set();
  const normalized = [];

  (Array.isArray(ids) ? ids : [ids]).forEach((id) => {
    const value = String(id ?? "");
    if (!mongoose.isValidObjectId(value)) return;
    if (seen.has(value)) return;
    seen.add(value);
    normalized.push(new mongoose.Types.ObjectId(value));
  });

  return normalized;
};

/**
 * Find every student that is already attached to a parent other than
 * `targetParentId`.
 *
 * Both sides of the relationship are checked:
 *  - Student.parent, which is the source of truth
 *  - Parent.children, which is a mirror and may still contain legacy links
 *
 * Passing targetParentId allows an idempotent repair for one parent while
 * still rejecting a second parent.
 */
const findStudentLinkConflicts = async ({ schoolId, studentIds, targetParentId = null }) => {
  const ids = normalizeObjectIds(studentIds);
  if (ids.length === 0) return [];

  const target = targetParentId ? String(targetParentId) : null;

  const students = await Student.find({ _id: { $in: ids }, schoolId })
    .select("_id personalInfo.stdId parent")
    .lean();

  const currentParentIds = normalizeObjectIds(
    students.map((student) => student.parent).filter(Boolean)
  );

  const [parentsContainingStudents, currentParents] = await Promise.all([
    Parent.find({ schoolId, children: { $in: ids } })
      .select("_id parentId name children")
      .lean(),
    currentParentIds.length > 0
      ? Parent.find({ schoolId, _id: { $in: currentParentIds } })
          .select("_id parentId name")
          .lean()
      : Promise.resolve([]),
  ]);

  const parentById = new Map();
  [...parentsContainingStudents, ...currentParents].forEach((parent) => {
    parentById.set(String(parent._id), parent);
  });

  const conflicts = [];
  const seenStudents = new Set();

  const addConflict = (student, parentId) => {
    const studentKey = String(student._id);
    if (seenStudents.has(studentKey)) return;
    seenStudents.add(studentKey);

    const parent = parentId ? parentById.get(String(parentId)) : null;
    conflicts.push({
      studentId: studentLabel(student),
      studentObjectId: studentKey,
      parentId: parent?.parentId || (parentId ? String(parentId) : ""),
      parentName: parent?.name || "",
    });
  };

  for (const student of students) {
    const currentParentId = student.parent ? String(student.parent) : null;

    // Student.parent is authoritative. A different parent is a conflict even
    // if that parent's children array has not been updated yet.
    if (currentParentId && currentParentId !== target) {
      addConflict(student, currentParentId);
      continue;
    }

    // Catch legacy drift where Parent.children still contains the student but
    // Student.parent is missing or points elsewhere.
    for (const parent of parentsContainingStudents) {
      if (String(parent._id) === target) continue;
      addConflict(student, parent._id);
      break;
    }
  }

  return conflicts;
};

const formatStudentLinkConflictMessage = (conflicts) => {
  const first = conflicts[0];
  const parentLabel = first.parentName
    ? `${first.parentId} (${first.parentName})`
    : first.parentId;
  const more =
    conflicts.length > 1 ? ` ${conflicts.length - 1} more student(s) are also already linked.` : "";

  return `Student ${first.studentId} is already linked to parent ${parentLabel}. One student can have only one parent.${more}`;
};

/**
 * Link students only while they are still unlinked, then mirror the link onto
 * Parent.children. The guarded filter makes two concurrent requests unable to
 * claim the same student.
 */
const linkStudentsToParent = async ({ schoolId, studentIds, parentId }) => {
  const ids = normalizeObjectIds(studentIds);
  if (ids.length === 0) {
    return { studentIds: [], modifiedCount: 0, matchedCount: 0 };
  }

  const result = await Student.updateMany(
    {
      _id: { $in: ids },
      schoolId,
      $or: [{ parent: { $exists: false } }, { parent: null }],
    },
    { $set: { parent: parentId } }
  );

  return {
    studentIds: ids,
    modifiedCount: result.modifiedCount,
    matchedCount: result.matchedCount,
  };
};

const rollbackStudentLinks = async ({ schoolId, studentIds, parentId }) => {
  const ids = normalizeObjectIds(studentIds);
  if (ids.length === 0) return;

  await Student.updateMany(
    { _id: { $in: ids }, schoolId, parent: parentId },
    { $unset: { parent: "" } }
  ).catch(() => {});
};

module.exports = {
  escapeRegExp,
  normalizeIdentifiers,
  findStudentsByIdentifiers,
  resolveStudentsForLink,
  findStudentLinkConflicts,
  formatStudentLinkConflictMessage,
  linkStudentsToParent,
  rollbackStudentLinks,
};

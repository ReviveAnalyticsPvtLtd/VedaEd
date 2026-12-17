const mongoose = require("mongoose");
const Staff = require("./staffModels");
const StaffIdCounter = require("./staffIdCounterModel");
const StaffAttendance = require("./staffAttendanceModel");
const StaffLeave = require("./staffLeaveModel");
const StaffPayroll = require("./staffPayrollModel");
const LeavePolicy = require("./leavePolicyModel");
const AssignTeacher = require("../assignTeachersToClass/assignTeacherSchema");
const Assignment = require("../assignment/assignment");
const Timetable = require("../Timetable/timeTableSchema");
const Student = require("../student/studentModels");
const Attendance = require("../attendence/attendenceSchema");
const Message = require("../communication/messageModel");
const CalendarEvent = require("../calendar/calendarModel");
const Class = require("../class/classSchema");
const Parent = require("../parents/parentModel");
const User = require("../../models/User");
const {
  getLeaveCycleRange,
  leaveFullyInsideCycle,
  isStrictlyBeforeToday,
  countEffectiveLeave,
  sortLeavesByApplyDate,
  allocatePaidUnpaid,
  sumEffective,
  attendanceNoteForLeave,
  startOfLocalDay,
} = require("./leaveCalculation");
const {
  normalizeEmail,
  findExistingUserForEmail,
  emailCaseInsensitiveRegex,
} = require("../../utils/emailUtils");
const { loadHolidayDateKeySet } = require("./leaveHolidayHelper");

const ALLOWED_LEAVE_STATUSES = ["Pending", "Approved", "Disapproved"];

const normalizeRole = (role) => String(role || "").toLowerCase().trim();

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

// AssignTeacher and Assignment carry no schema-level schoolId of their own, so
// Class is the only tenant-owned anchor available for them. This mirrors the
// helper already used by assignTeacherControllers.js and
// assignmentController.js.
const getSchoolClassIds = async (schoolId) =>
  (await Class.find({ schoolId }).select("_id")).map((c) => c._id);

// Message uses polymorphic sender/receiver refs, so ownership is proven by
// requiring both parties to be records of the authenticated school.
const getSchoolMessagePartyIds = async (schoolId) => {
  const [staffIds, studentIds, parentIds, userIds] = await Promise.all([
    Staff.find({ schoolId }).distinct("_id"),
    Student.find({ schoolId }).distinct("_id"),
    Parent.find({ schoolId }).distinct("_id"),
    User.find({ schoolId }).distinct("_id"),
  ]);
  return [...staffIds, ...studentIds, ...parentIds, ...userIds];
};

// StaffPayroll carries no schema-level schoolId of its own, so Staff is the
// only tenant-owned anchor available for its rows.
const getSchoolStaffIds = async (schoolId) =>
  Staff.find({ schoolId }).distinct("_id");

const hasAnyRole = (user, roles) => {
  const role = normalizeRole(user?.role);
  return roles.includes(role);
};

const normalizeLeaveStatus = (value) => {
  const raw = String(value || "").trim().toLowerCase();
  if (raw === "approved") return "Approved";
  if (raw === "disapproved" || raw === "rejected" || raw === "reject") return "Disapproved";
  if (raw === "pending") return "Pending";
  return null;
};

const parseDate = (value) => {
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
};

const normalizeDuration = (value) => {
  const allowed = ["Full Day", "Multiple Days", "Half Day - First Half", "Half Day - Second Half"];
  return allowed.includes(value) ? value : "Full Day";
};

const leaveDaysInclusive = (fromDate, toDate) => {
  const from = parseDate(fromDate);
  const to = parseDate(toDate);
  if (!from || !to || to < from) return 0;
  const fromUtc = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate());
  const toUtc = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate());
  return Math.floor((toUtc - fromUtc) / 86400000) + 1;
};

const getOrCreateLeavePolicy = async () => {
  let doc = await LeavePolicy.findOne({ key: "default" });
  if (!doc) {
    doc = await LeavePolicy.create({ key: "default" });
  }
  return doc;
};

const policyToPlain = (doc) => ({
  paidLeaveLimit: doc.paidLeaveLimit,
  maxLeaveLimit: doc.maxLeaveLimit,
  leaveCycle: doc.leaveCycle,
  cycleStartMonth: doc.cycleStartMonth,
  minLeavePerRequest: doc.minLeavePerRequest,
  maxLeavePerRequest: doc.maxLeavePerRequest,
  allowHalfDay: doc.allowHalfDay,
  excludeSundays: doc.excludeSundays,
  excludeHolidays: doc.excludeHolidays,
  autoConvertExtraToUnpaid: doc.autoConvertExtraToUnpaid,
});

const buildRowsForAllocation = async (staffId, cycle, policy, holidayKeys, excludeId) => {
  const leaves = await StaffLeave.find({
    staff: staffId,
    status: { $in: ["Pending", "Approved"] },
    ...(excludeId ? { _id: { $ne: excludeId } } : {}),
  })
    .select("fromDate toDate duration applyDate createdAt status effectiveDays paidDays unpaidDays")
    .lean();

  return leaves
    .filter((L) => leaveFullyInsideCycle(L.fromDate, L.toDate, cycle.start, cycle.end))
    .map((L) => {
      const { effective } = countEffectiveLeave(L.fromDate, L.toDate, L.duration, policy, holidayKeys);
      return {
        id: String(L._id),
        applyDate: L.applyDate || L.createdAt || new Date(),
        effectiveDays: effective,
        raw: L,
      };
    });
};

const validateAndAllocateForStaff = async ({
  staffId,
  parsedFrom,
  parsedTo,
  cleanDuration,
  policyDoc,
  excludeLeaveId,
  syntheticNewRow,
}) => {
  const policy = policyToPlain(policyDoc);
  if (!policy.allowHalfDay && String(cleanDuration || "").includes("Half")) {
    return { error: "Half-day leave is disabled by HR policy.", allocation: null, effective: 0, holidayKeys: null };
  }

  const cycle = getLeaveCycleRange(parsedFrom, policy.cycleStartMonth);
  if (!leaveFullyInsideCycle(parsedFrom, parsedTo, cycle.start, cycle.end)) {
    return {
      error: "Leave dates must fall entirely within the current leave policy cycle.",
      allocation: null,
      effective: 0,
      holidayKeys: null,
    };
  }

  const holidayKeys = await loadHolidayDateKeySet(cycle.start, cycle.end, policy.excludeHolidays, schoolId);
  const { effective, attendanceDates } = countEffectiveLeave(parsedFrom, parsedTo, cleanDuration, policy, holidayKeys);

  if (effective <= 0) {
    return {
      error: "No billable leave days in the selected range (check weekends, holidays, or policy).",
      allocation: null,
      effective: 0,
      holidayKeys,
      attendanceDates,
    };
  }
  if (effective < (policy.minLeavePerRequest ?? 0.5) - 1e-9) {
    return {
      error: `Minimum leave per request is ${policy.minLeavePerRequest} day(s).`,
      allocation: null,
      effective,
      holidayKeys,
      attendanceDates,
    };
  }
  if (effective > (policy.maxLeavePerRequest ?? 10) + 1e-9) {
    return {
      error: `Maximum leave per request is ${policy.maxLeavePerRequest} day(s).`,
      allocation: null,
      effective,
      holidayKeys,
      attendanceDates,
    };
  }

  const rows = await buildRowsForAllocation(staffId, cycle, policy, holidayKeys, excludeLeaveId);
  const withNew = syntheticNewRow
    ? rows.concat([
      {
        id: syntheticNewRow.tempId,
        applyDate: syntheticNewRow.applyDate,
        effectiveDays: effective,
      },
    ])
    : rows;

  const sorted = sortLeavesByApplyDate(withNew);
  if (sumEffective(sorted) > policy.maxLeaveLimit + 1e-9) {
    return {
      error: "Maximum leave limit exceeded for this leave cycle.",
      allocation: null,
      effective,
      holidayKeys,
      attendanceDates,
    };
  }

  const { error, allocation } = allocatePaidUnpaid(sorted, policy);
  if (error) {
    return { error, allocation: null, effective, holidayKeys, attendanceDates };
  }

  return { error: null, allocation, effective, holidayKeys, attendanceDates, cycle, policy };
};

const findOverlappingLeave = async (staffId, from, to, excludeId) => {
  const q = {
    staff: staffId,
    status: { $in: ["Pending", "Approved"] },
    fromDate: { $lte: to },
    toDate: { $gte: from },
  };
  if (excludeId) q._id = { $ne: excludeId };
  return StaffLeave.findOne(q).select("_id").lean();
};

const upsertLeaveAttendance = async (staffId, leaveId, attendanceDates) => {
  const note = attendanceNoteForLeave(leaveId);
  const ops = attendanceDates.map((row) => {
    const day = startOfLocalDay(row.date);
    return {
      updateOne: {
        filter: { staff: staffId, date: day },
        update: {
          $set: {
            status: row.status,
            note,
          },
        },
        upsert: true,
      },
    };
  });
  if (ops.length) await StaffAttendance.bulkWrite(ops);
};

const removeLeaveAttendance = async (staffId, leaveId) => {
  const note = attendanceNoteForLeave(leaveId);
  await StaffAttendance.deleteMany({ staff: staffId, note });
};

// Staff apply leave
exports.applyStaffLeave = async (req, res) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  try {
    if (!hasAnyRole(req.user, ["staff", "teacher"])) {
      return res.status(403).json({ success: false, message: "Only staff users can apply for leave" });
    }
    if (!req.user?.refId) {
      return res.status(400).json({ success: false, message: "Staff reference missing in token" });
    }

    const { leaveType, fromDate, toDate, reason, duration } = req.body;
    const cleanLeaveType = String(leaveType || "").trim();
    const cleanReason = String(reason || "").trim();
    const cleanDuration = normalizeDuration(duration);
    const parsedFrom = parseDate(fromDate);
    const parsedTo = parseDate(toDate);

    if (!cleanLeaveType) {
      return res.status(400).json({ success: false, message: "leaveType is required" });
    }
    if (!parsedFrom || !parsedTo) {
      return res.status(400).json({ success: false, message: "Valid fromDate and toDate are required" });
    }
    if (isStrictlyBeforeToday(parsedFrom) || isStrictlyBeforeToday(parsedTo)) {
      return res.status(400).json({ success: false, message: "Past leave dates are not allowed" });
    }
    if (parsedTo < parsedFrom) {
      return res.status(400).json({ success: false, message: "toDate cannot be before fromDate" });
    }
    if (cleanDuration.includes("Half") && parsedFrom.toDateString() !== parsedTo.toDateString()) {
      return res.status(400).json({ success: false, message: "Half-day leave must be for same start and end date" });
    }
    if (cleanDuration === "Multiple Days" && leaveDaysInclusive(parsedFrom, parsedTo) <= 1) {
      return res.status(400).json({ success: false, message: "Multiple Days leave requires a range of at least 2 days" });
    }
    if (!cleanReason) {
      return res.status(400).json({ success: false, message: "reason is required" });
    }

    const policyDoc = await getOrCreateLeavePolicy();
    const tempId = `new-${Date.now()}`;
    const check = await validateAndAllocateForStaff({
      staffId: req.user.refId,
      parsedFrom,
      parsedTo,
      cleanDuration,
      policyDoc,
      excludeLeaveId: null,
      syntheticNewRow: { tempId, applyDate: new Date() },
    });

    if (check.error) {
      return res.status(400).json({ success: false, message: check.error });
    }

    const overlap = await findOverlappingLeave(req.user.refId, parsedFrom, parsedTo, null);
    if (overlap) {
      return res.status(400).json({
        success: false,
        message: "This leave overlaps an existing pending or approved request.",
      });
    }

    const split = check.allocation.get(tempId);
    const leave = await StaffLeave.create({
      staff: req.user.refId,
      leaveType: cleanLeaveType,
      duration: cleanDuration,
      fromDate: parsedFrom,
      toDate: parsedTo,
      days: check.effective,
      effectiveDays: check.effective,
      paidDays: split.paidDays,
      unpaidDays: split.unpaidDays,
      reason: cleanReason,
      status: "Pending",
      applyDate: new Date(),
    });

    const populated = await StaffLeave.findById(leave._id).populate(
      "staff",
      "personalInfo.name personalInfo.staffId"
    );

    return res.status(201).json({
      success: true,
      message: "Leave request submitted successfully",
      leave: populated,
    });
  } catch (error) {
    console.error("Error applying leave:", error);
    return res.status(500).json({ success: false, message: "Internal Server Error" });
  }
};

// Staff self leave list
exports.getMyStaffLeaveRequests = async (req, res) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  try {
    if (!hasAnyRole(req.user, ["staff", "teacher"])) {
      return res.status(403).json({ success: false, message: "Only staff users can view own leave requests" });
    }
    if (!req.user?.refId) {
      return res.status(400).json({ success: false, message: "Staff reference missing in token" });
    }

    const leaves = await StaffLeave.find({ staff: req.user.refId })
      .populate("staff", "personalInfo.name personalInfo.staffId")
      .sort({ createdAt: -1 });

    return res.status(200).json({ success: true, leaves });
  } catch (error) {
    console.error("Error fetching self leave requests:", error);
    return res.status(500).json({ success: false, message: "Internal Server Error" });
  }
};

// Staff update own pending leave request
exports.updateMyStaffLeaveRequest = async (req, res) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  try {
    if (!hasAnyRole(req.user, ["staff", "teacher"])) {
      return res.status(403).json({ success: false, message: "Only staff users can update own leave requests" });
    }
    if (!req.user?.refId) {
      return res.status(400).json({ success: false, message: "Staff reference missing in token" });
    }

    const { id } = req.params;
    const { leaveType, fromDate, toDate, reason, duration } = req.body;
    const cleanLeaveType = String(leaveType || "").trim();
    const cleanReason = String(reason || "").trim();
    const cleanDuration = normalizeDuration(duration);
    const parsedFrom = parseDate(fromDate);
    const parsedTo = parseDate(toDate);

    if (!cleanLeaveType) {
      return res.status(400).json({ success: false, message: "leaveType is required" });
    }
    if (!parsedFrom || !parsedTo) {
      return res.status(400).json({ success: false, message: "Valid fromDate and toDate are required" });
    }
    if (isStrictlyBeforeToday(parsedFrom) || isStrictlyBeforeToday(parsedTo)) {
      return res.status(400).json({ success: false, message: "Past leave dates are not allowed" });
    }
    if (parsedTo < parsedFrom) {
      return res.status(400).json({ success: false, message: "toDate cannot be before fromDate" });
    }
    if (cleanDuration.includes("Half") && parsedFrom.toDateString() !== parsedTo.toDateString()) {
      return res.status(400).json({ success: false, message: "Half-day leave must be for same start and end date" });
    }
    if (cleanDuration === "Multiple Days" && leaveDaysInclusive(parsedFrom, parsedTo) <= 1) {
      return res.status(400).json({ success: false, message: "Multiple Days leave requires a range of at least 2 days" });
    }
    if (!cleanReason) {
      return res.status(400).json({ success: false, message: "reason is required" });
    }

    const existing = await StaffLeave.findById(id);
    if (!existing) {
      return res.status(404).json({ success: false, message: "Leave request not found" });
    }
    if (String(existing.staff) !== String(req.user.refId)) {
      return res.status(403).json({ success: false, message: "You can only update your own leave request" });
    }
    if (existing.status !== "Pending") {
      return res.status(400).json({ success: false, message: "Only pending leave request can be updated" });
    }

    const policyDoc = await getOrCreateLeavePolicy();
    const tempId = String(existing._id);
    const check = await validateAndAllocateForStaff({
      staffId: req.user.refId,
      parsedFrom,
      parsedTo,
      cleanDuration,
      policyDoc,
      excludeLeaveId: existing._id,
      syntheticNewRow: { tempId, applyDate: existing.applyDate || existing.createdAt || new Date() },
    });

    if (check.error) {
      return res.status(400).json({ success: false, message: check.error });
    }

    const overlap = await findOverlappingLeave(req.user.refId, parsedFrom, parsedTo, existing._id);
    if (overlap) {
      return res.status(400).json({
        success: false,
        message: "This leave overlaps an existing pending or approved request.",
      });
    }

    const split = check.allocation.get(tempId);
    const updated = await StaffLeave.findByIdAndUpdate(
      id,
      {
        leaveType: cleanLeaveType,
        duration: cleanDuration,
        fromDate: parsedFrom,
        toDate: parsedTo,
        days: check.effective,
        effectiveDays: check.effective,
        paidDays: split.paidDays,
        unpaidDays: split.unpaidDays,
        reason: cleanReason,
      },
      { new: true }
    ).populate("staff", "personalInfo.name personalInfo.staffId");

    return res.status(200).json({
      success: true,
      message: "Leave request updated successfully",
      leave: updated,
    });
  } catch (error) {
    console.error("Error updating self leave request:", error);
    return res.status(500).json({ success: false, message: "Internal Server Error" });
  }
};

// Get all leave requests
exports.getStaffLeaveRequests = async (req, res) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  try {
    if (!hasAnyRole(req.user, ["hr", "admin"])) {
      return res.status(403).json({ success: false, message: "Only HR/Admin can view all leave requests" });
    }
    const leaves = await StaffLeave.find()
      .populate("staff", "personalInfo.name personalInfo.staffId")
      .sort({ createdAt: -1 });
    res.status(200).json({ success: true, leaves });
  } catch (error) {
    console.error("Error fetching leave requests:", error);
    res.status(500).json({ success: false, message: "Internal Server Error" });
  }
};

// Update leave status
exports.updateStaffLeaveStatus = async (req, res) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  try {
    if (!hasAnyRole(req.user, ["hr", "admin"])) {
      return res.status(403).json({ success: false, message: "Only HR/Admin can approve or reject leave" });
    }
    const { id } = req.params;
    const { status, note } = req.body;
    const normalizedStatus = normalizeLeaveStatus(status);
    if (!normalizedStatus || !ALLOWED_LEAVE_STATUSES.includes(normalizedStatus)) {
      return res.status(400).json({
        success: false,
        message: "Invalid status. Allowed values: Pending, Approved, Disapproved",
      });
    }

    const existing = await StaffLeave.findById(id);
    if (!existing) return res.status(404).json({ success: false, message: "Leave request not found" });

    if (existing.status === "Cancelled") {
      return res.status(400).json({ success: false, message: "Cancelled leave cannot be changed" });
    }

    const staffId = existing.staff;
    const policyDoc = await getOrCreateLeavePolicy();

    if (normalizedStatus === "Approved") {
      if (existing.status !== "Pending") {
        return res.status(400).json({ success: false, message: "Only pending requests can be approved" });
      }

      const check = await validateAndAllocateForStaff({
        staffId,
        parsedFrom: existing.fromDate,
        parsedTo: existing.toDate,
        cleanDuration: existing.duration,
        policyDoc,
        excludeLeaveId: existing._id,
        syntheticNewRow: {
          tempId: String(existing._id),
          applyDate: existing.applyDate || existing.createdAt || new Date(),
        },
      });

      if (check.error) {
        return res.status(400).json({ success: false, message: check.error });
      }

      const overlap = await findOverlappingLeave(staffId, existing.fromDate, existing.toDate, existing._id);
      if (overlap) {
        return res.status(400).json({
          success: false,
          message: "This leave overlaps another pending or approved request.",
        });
      }

      const split = check.allocation.get(String(existing._id));
      const { attendanceDates } = countEffectiveLeave(
        existing.fromDate,
        existing.toDate,
        existing.duration,
        policyToPlain(policyDoc),
        check.holidayKeys
      );

      const updated = await StaffLeave.findByIdAndUpdate(
        id,
        {
          status: "Approved",
          note: typeof note === "string" ? note.trim() : "",
          reviewedBy: req.user?.userId || null,
          reviewedAt: new Date(),
          days: check.effective,
          effectiveDays: check.effective,
          paidDays: split.paidDays,
          unpaidDays: split.unpaidDays,
        },
        { new: true }
      ).populate("staff", "personalInfo.name personalInfo.staffId");

      await upsertLeaveAttendance(staffId, id, attendanceDates);
      return res.status(200).json({ success: true, leave: updated });
    }

    if (normalizedStatus === "Disapproved") {
      if (existing.status === "Approved") {
        await removeLeaveAttendance(staffId, id);
      }
      const updated = await StaffLeave.findByIdAndUpdate(
        id,
        {
          status: "Disapproved",
          note: typeof note === "string" ? note.trim() : "",
          reviewedBy: req.user?.userId || null,
          reviewedAt: new Date(),
          ...(existing.status === "Approved"
            ? { paidDays: 0, unpaidDays: 0, effectiveDays: 0, days: 0 }
            : {}),
        },
        { new: true }
      ).populate("staff", "personalInfo.name personalInfo.staffId");
      return res.status(200).json({ success: true, leave: updated });
    }

    const updated = await StaffLeave.findByIdAndUpdate(
      id,
      {
        status: normalizedStatus,
        note: typeof note === "string" ? note.trim() : "",
        reviewedBy: req.user?.userId || null,
        reviewedAt: new Date(),
      },
      { new: true }
    ).populate("staff", "personalInfo.name personalInfo.staffId");

    return res.status(200).json({ success: true, leave: updated });
  } catch (error) {
    console.error("Error updating leave status:", error);
    return res.status(500).json({ success: false, message: "Internal Server Error" });
  }
};

exports.getLeavePolicy = async (req, res) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  try {
    if (!hasAnyRole(req.user, ["hr", "admin", "staff", "teacher"])) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }
    const doc = await getOrCreateLeavePolicy();
    return res.status(200).json({ success: true, policy: doc });
  } catch (error) {
    console.error("Error fetching leave policy:", error);
    return res.status(500).json({ success: false, message: "Internal Server Error" });
  }
};

exports.updateLeavePolicy = async (req, res) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  try {
    if (!hasAnyRole(req.user, ["hr", "admin"])) {
      return res.status(403).json({ success: false, message: "Only HR/Admin can update leave policy" });
    }
    const current = await LeavePolicy.findOne({ key: "default" }).lean();
    const allowed = [
      "paidLeaveLimit",
      "maxLeaveLimit",
      "leaveCycle",
      "cycleStartMonth",
      "minLeavePerRequest",
      "maxLeavePerRequest",
      "allowHalfDay",
      "excludeSundays",
      "excludeHolidays",
      "autoConvertExtraToUnpaid",
    ];
    const patch = {};
    for (const key of allowed) {
      if (Object.prototype.hasOwnProperty.call(req.body, key)) {
        patch[key] = req.body[key];
      }
    }
    if (patch.paidLeaveLimit !== undefined) {
      patch.paidLeaveLimit = Math.max(0, Number(patch.paidLeaveLimit) || 0);
    }
    if (patch.maxLeaveLimit !== undefined) {
      patch.maxLeaveLimit = Math.max(0, Number(patch.maxLeaveLimit) || 0);
    }
    const paid =
      patch.paidLeaveLimit !== undefined ? patch.paidLeaveLimit : current?.paidLeaveLimit ?? 15;
    const maxL = patch.maxLeaveLimit !== undefined ? patch.maxLeaveLimit : current?.maxLeaveLimit ?? 20;
    if (maxL < paid) {
      return res.status(400).json({
        success: false,
        message: "Maximum leave limit must be greater than or equal to paid leave limit.",
      });
    }
    if (patch.cycleStartMonth !== undefined) {
      patch.cycleStartMonth = Math.min(12, Math.max(1, Number(patch.cycleStartMonth) || 1));
    }
    if (patch.minLeavePerRequest !== undefined) {
      patch.minLeavePerRequest = Math.max(0.5, Number(patch.minLeavePerRequest) || 0.5);
    }
    if (patch.maxLeavePerRequest !== undefined) {
      patch.maxLeavePerRequest = Math.max(0.5, Number(patch.maxLeavePerRequest) || 0.5);
    }
    const minReq =
      patch.minLeavePerRequest !== undefined
        ? patch.minLeavePerRequest
        : current?.minLeavePerRequest ?? 0.5;
    const maxReq =
      patch.maxLeavePerRequest !== undefined
        ? patch.maxLeavePerRequest
        : current?.maxLeavePerRequest ?? 10;
    if (maxReq < minReq) {
      return res.status(400).json({
        success: false,
        message: "Maximum leave per request must be greater than or equal to minimum leave per request.",
      });
    }
    patch.updatedBy = req.user?.userId || null;

    const doc = await LeavePolicy.findOneAndUpdate({ key: "default" }, { $set: patch }, { new: true, upsert: true });
    return res.status(200).json({ success: true, policy: doc });
  } catch (error) {
    console.error("Error updating leave policy:", error);
    return res.status(500).json({ success: false, message: "Internal Server Error" });
  }
};

exports.getMyLeaveBalance = async (req, res) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  try {
    if (!hasAnyRole(req.user, ["staff", "teacher"])) {
      return res.status(403).json({ success: false, message: "Only staff can view leave balance" });
    }
    if (!req.user?.refId) {
      return res.status(400).json({ success: false, message: "Staff reference missing in token" });
    }

    const policyDoc = await getOrCreateLeavePolicy();
    const policy = policyToPlain(policyDoc);
    const ref = new Date();
    const cycle = getLeaveCycleRange(ref, policy.cycleStartMonth);
    const holidayKeys = await loadHolidayDateKeySet(cycle.start, cycle.end, policy.excludeHolidays, schoolId);

    const leaves = await StaffLeave.find({
      staff: req.user.refId,
      status: { $in: ["Pending", "Approved"] },
    })
      .select("fromDate toDate duration applyDate createdAt status effectiveDays paidDays unpaidDays days")
      .lean();

    const inCycle = leaves.filter((L) => leaveFullyInsideCycle(L.fromDate, L.toDate, cycle.start, cycle.end));

    const allocRows = inCycle.map((L) => {
      const { effective } = countEffectiveLeave(L.fromDate, L.toDate, L.duration, policy, holidayKeys);
      return {
        id: String(L._id),
        applyDate: L.applyDate || L.createdAt || new Date(),
        effectiveDays: effective,
      };
    });
    const sortedAlloc = sortLeavesByApplyDate(allocRows);
    const { allocation, error: allocErr } = allocatePaidUnpaid(sortedAlloc, policy);

    const approved = inCycle.filter((L) => L.status === "Approved");
    const pending = inCycle.filter((L) => L.status === "Pending");

    const usedPaid = approved.reduce((s, L) => s + (Number(L.paidDays) || 0), 0);
    const usedUnpaid = approved.reduce((s, L) => s + (Number(L.unpaidDays) || 0), 0);
    const usedEffectiveApproved = approved.reduce((s, L) => {
      const { effective } = countEffectiveLeave(L.fromDate, L.toDate, L.duration, policy, holidayKeys);
      const val = L.effectiveDays != null ? Number(L.effectiveDays) : effective;
      return s + val;
    }, 0);

    let pendingPaidReserved = 0;
    let pendingUnpaidReserved = 0;
    let pendingEffective = 0;
    if (!allocErr && allocation) {
      pending.forEach((L) => {
        const a = allocation.get(String(L._id));
        if (a) {
          pendingPaidReserved += a.paidDays;
          pendingUnpaidReserved += a.unpaidDays;
        }
        const { effective } = countEffectiveLeave(L.fromDate, L.toDate, L.duration, policy, holidayKeys);
        pendingEffective += effective;
      });
    }

    return res.status(200).json({
      success: true,
      cycle: { start: cycle.start, end: cycle.end },
      policy,
      usedPaidLeaves: usedPaid,
      usedUnpaidLeaves: usedUnpaid,
      remainingPaidLeaves: Math.max(0, policy.paidLeaveLimit - usedPaid - pendingPaidReserved),
      totalPaidLimit: policy.paidLeaveLimit,
      maxLeaveLimit: policy.maxLeaveLimit,
      usedLeaveUnitsApproved: usedEffectiveApproved,
      pendingLeaveUnits: pendingEffective,
      remainingMaxLeaveUnits: Math.max(
        0,
        policy.maxLeaveLimit - usedEffectiveApproved - pendingEffective
      ),
      allocationNote: allocErr || null,
    });
  } catch (error) {
    console.error("Error building leave balance:", error);
    return res.status(500).json({ success: false, message: "Internal Server Error" });
  }
};

exports.cancelApprovedLeave = async (req, res) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  try {
    if (!hasAnyRole(req.user, ["hr", "admin"])) {
      return res.status(403).json({ success: false, message: "Only HR/Admin can cancel approved leave" });
    }
    const { id } = req.params;
    const existing = await StaffLeave.findById(id);
    if (!existing) return res.status(404).json({ success: false, message: "Leave request not found" });
    if (existing.status !== "Approved") {
      return res.status(400).json({ success: false, message: "Only approved leave can be cancelled" });
    }

    await removeLeaveAttendance(existing.staff, id);
    const updated = await StaffLeave.findByIdAndUpdate(
      id,
      {
        status: "Cancelled",
        paidDays: 0,
        unpaidDays: 0,
        effectiveDays: 0,
        days: 0,
        note: typeof req.body?.note === "string" ? req.body.note.trim() : existing.note,
        reviewedBy: req.user?.userId || null,
        reviewedAt: new Date(),
      },
      { new: true }
    ).populate("staff", "personalInfo.name personalInfo.staffId");

    return res.status(200).json({ success: true, leave: updated });
  } catch (error) {
    console.error("Error cancelling leave:", error);
    return res.status(500).json({ success: false, message: "Internal Server Error" });
  }
};

const parseAmount = (value) => {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  if (typeof value === "string") {
    const normalized = value.replace(/,/g, "").trim();
    const parsed = Number(normalized);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
};

const mapPaymentStatusToPayrollStatus = (status) => {
  return status === "Paid" ? "Paid" : "Pending";
};

// Get payroll for a month/year
exports.getStaffPayroll = async (req, res) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  try {
    const month = Number(req.query.month);
    const year = Number(req.query.year);

    if (!Number.isInteger(month) || month < 1 || month > 12 || !Number.isInteger(year) || year < 1900) {
      return res.status(400).json({ success: false, message: "Valid month and year are required" });
    }

    const staffIds = await getSchoolStaffIds(schoolId);
    let payrolls = await StaffPayroll.find({ month, year, staff: { $in: staffIds } })
      .populate("staff", "personalInfo.name personalInfo.staffId personalInfo.role");

    // Seed monthly payroll rows for active staff when none exist yet.
    if (payrolls.length === 0) {
      const activeStaff = await Staff.find({ status: "Active", schoolId }).select("salaryDetails").lean();
      if (activeStaff.length > 0) {
        const seedDocs = activeStaff.map((staffDoc) => ({
          staff: staffDoc._id,
          month,
          year,
          basic: parseAmount(staffDoc?.salaryDetails?.salary),
          allowances: 0,
          deductions: 0,
          payStatus: mapPaymentStatusToPayrollStatus(staffDoc?.salaryDetails?.paymentStatus),
          note: "",
        }));

        try {
          await StaffPayroll.insertMany(seedDocs, { ordered: false });
        } catch (seedError) {
          // Ignore duplicate key races and continue with latest data fetch.
          if (seedError?.code !== 11000) {
            throw seedError;
          }
        }

        payrolls = await StaffPayroll.find({ month, year, staff: { $in: staffIds } })
          .populate("staff", "personalInfo.name personalInfo.staffId personalInfo.role");
      }
    }

    res.status(200).json({ success: true, payrolls });
  } catch (error) {
    console.error("Error fetching payroll:", error);
    res.status(500).json({ success: false, message: "Internal Server Error" });
  }
};

exports.getPayrollTrend = async (req, res) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  try {
    const requested = Number(req.query.months);
    const months = Number.isFinite(requested) && requested > 0 ? Math.min(requested, 24) : 12;
    const now = new Date();
    const rangeStart = new Date(now.getFullYear(), now.getMonth() - (months - 1), 1);

    const staffIds = await getSchoolStaffIds(schoolId);
    const rows = await StaffPayroll.find({
      staff: { $in: staffIds },
      year: { $gte: rangeStart.getFullYear() },
    }).select("month year basic allowances deductions").lean();

    const buckets = [];
    const bucketByKey = new Map();
    for (let i = months - 1; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      const bucket = { month: d.toLocaleString("en", { month: "short" }), amount: 0 };
      buckets.push(bucket);
      bucketByKey.set(key, bucket);
    }

    rows.forEach((row) => {
      const key = `${row.year}-${String(row.month).padStart(2, "0")}`;
      const bucket = bucketByKey.get(key);
      if (!bucket) return;
      bucket.amount +=
        (Number(row.basic) || 0) +
        (Number(row.allowances) || 0) -
        (Number(row.deductions) || 0);
    });

    res.status(200).json({ success: true, trend: buckets });
  } catch (error) {
    console.error("Error building payroll trend:", error);
    res.status(500).json({
      success: false,
      message: "Internal Server Error",
    });
  }
};

// Update payroll status
exports.updateStaffPayroll = async (req, res) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  try {
    const { id } = req.params;
    const { payStatus, note } = req.body;
    const updated = await StaffPayroll.findOneAndUpdate(
      { _id: id, staff: { $in: await getSchoolStaffIds(schoolId) } },
      { payStatus, note },
      { new: true }
    );
    if (!updated) return res.status(404).json({ success: false, message: "Payroll record not found" });
    res.status(200).json({ success: true, payroll: updated });
  } catch (error) {
    console.error("Error updating payroll:", error);
    res.status(500).json({ success: false, message: "Internal Server Error" });
  }
};
const path = require("path");
const fs = require("fs");
const UPLOADS_DIR = path.resolve(__dirname, "../../../public/uploads");

const safeDocumentPath = (filename) => {
  const normalizedFilename = path.basename(filename);
  return path.join(UPLOADS_DIR, normalizedFilename);
};

const rolePrefixes = {
  teacher: "TCH",
  admin: "ADM",
  accountant: "ACC",
  staff: "STF" // fallback
};

const computeMaxStaffSequence = async (yearPrefix) => {
  const yearRegex = new RegExp(`^${yearPrefix}\\d+$`);
  // personalInfo.staffId is globally unique on the Staff collection, so scan across all schools.
  const existingYearStaff = await Staff.find({
    "personalInfo.staffId": { $regex: yearRegex },
  })
    .select("personalInfo.staffId")
    .lean();

  return existingYearStaff.reduce((max, staff) => {
    const value = staff?.personalInfo?.staffId || "";
    const sequencePart = value.split("-")[2];
    const parsed = Number(sequencePart);
    return Number.isInteger(parsed) ? Math.max(max, parsed) : max;
  }, 0);
};

const generateStaffId = async (schoolId) => {
  const currentYear = new Date().getFullYear();
  const yearPrefix = `TCH-${currentYear}-`;
  await ensureYearCounterInitialized(currentYear, yearPrefix, schoolId);

  let counterDoc = await StaffIdCounter.findOneAndUpdate(
    { year: currentYear },
    { $inc: { sequence: 1 } },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );
  let candidate = `TCH-${currentYear}-${String(counterDoc.sequence).padStart(3, "0")}`;

  if (await Staff.exists({ "personalInfo.staffId": candidate })) {
    const maxExistingSequence = await computeMaxStaffSequence(yearPrefix);
    await StaffIdCounter.updateMany(
      { year: currentYear },
      { $max: { sequence: maxExistingSequence } }
    );
    counterDoc = await StaffIdCounter.findOneAndUpdate(
      { year: currentYear },
      { $inc: { sequence: 1 } },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );
    candidate = `TCH-${currentYear}-${String(counterDoc.sequence).padStart(3, "0")}`;
  }

  return candidate;
};

exports.generateStaffId = generateStaffId;

const ensureYearCounterInitialized = async (currentYear, yearPrefix, schoolId) => {
  const hasCounter = await StaffIdCounter.exists({ year: currentYear });
  if (hasCounter) return;

  const maxExistingSequence = await computeMaxStaffSequence(yearPrefix);

  await StaffIdCounter.findOneAndUpdate(
    { year: currentYear },
    { $setOnInsert: { sequence: maxExistingSequence } },
    { upsert: true }
  );
};

exports.getNextStaffIdPreview = async (req, res) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  try {
    const currentYear = new Date().getFullYear();
    const yearPrefix = `TCH-${currentYear}-`;
    await ensureYearCounterInitialized(currentYear, yearPrefix, schoolId);
    const counterDoc = await StaffIdCounter.findOne({ year: currentYear }).lean();
    const nextSequence = (counterDoc?.sequence || 0) + 1;
    const nextStaffId = `TCH-${currentYear}-${String(nextSequence).padStart(3, "0")}`;
    return res.status(200).json({ success: true, staffId: nextStaffId });
  } catch (error) {
    console.error("Error generating next staff id preview:", error);
    return res.status(500).json({ success: false, message: "Internal Server Error" });
  }
};

exports.createStaff = async (req, res) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  const { personalInfo, status } = req.body;
  let newStaff = null;
  try {
    const requiredFields = ["name", "role", "email", "password", "department"];
    for (let fields of requiredFields) {
      if (!personalInfo?.[fields] || !String(personalInfo[fields]).trim()) {
        return res.status(400).json({
          success: false,
          message: `${fields} is required`
        });
      }
    }

    const normalizedEmail = normalizeEmail(personalInfo.email);
    personalInfo.email = normalizedEmail;
    if (personalInfo.username) {
      personalInfo.username = String(personalInfo.username).trim();
    }

    const existingUser = await findExistingUserForEmail(User, normalizedEmail);
    if (existingUser) {
      return res.status(409).json({
        success: false,
        message: "An account with this email address already exists. Please use a different email address."
      });
    }

    const existingStaffInSchool = await Staff.findOne({
      schoolId,
      $or: [
        { "personalInfo.email": emailCaseInsensitiveRegex(normalizedEmail) },
        ...(personalInfo.username
          ? [{ "personalInfo.username": personalInfo.username }]
          : []),
      ],
    })
      .select("_id")
      .lean();
    if (existingStaffInSchool) {
      return res.status(409).json({
        success: false,
        message: "A staff member with this email or username already exists in this school."
      });
    }

    if (personalInfo.role) {
      const validRoles = ["Teacher", "Principal", "Accountant", "Admin", "HR", "Other"];
      const normalizedRole = personalInfo.role.charAt(0).toUpperCase() + personalInfo.role.slice(1).toLowerCase();
      if (validRoles.includes(normalizedRole)) {
        personalInfo.role = normalizedRole;
      }
    }
    personalInfo.staffId = await generateStaffId(schoolId);
    if (!personalInfo.username) {
      personalInfo.username = `${personalInfo.role}_${personalInfo.staffId}`;
    }
    const staffData = {
      personalInfo,
      status,
      schoolId,
    };
    if (personalInfo.assignedClasses) {
      staffData.classesAssigned = personalInfo.assignedClasses;
      delete personalInfo.assignedClasses;
    }

    let roleName = "staff"; // default
    if (personalInfo.role === "Teacher") roleName = "teacher";
    else if (personalInfo.role === "Admin") roleName = "admin";
    else if (personalInfo.role === "HR") roleName = "hr";
    else if (personalInfo.role === "Receptionist") roleName = "receptionist";
    else if (personalInfo.role === "Admission") roleName = "admission";

    const RoleModel = require('../../models/Role');
    const roleDoc = await RoleModel.findOne({ name: roleName });

    newStaff = await Staff.create(staffData);

    // Create User record atomically with Staff so partial accounts are never left behind.
    if (roleDoc) {
      try {
        await User.create({
          name: personalInfo.name,
          email: normalizedEmail || personalInfo.username,
          password: personalInfo.password,
          roleId: roleDoc._id,
          refId: newStaff._id,
          schoolId,
          status: 'active'
        });
        console.log("Auth User created for staff");
      } catch (authErr) {
        await Staff.findByIdAndDelete(newStaff._id).catch(() => { });
        if (authErr.code === 11000) {
          return res.status(409).json({
            success: false,
            message: "An account with this email address already exists. Please use a different email address."
          });
        }
        throw authErr;
      }
    }
    const staff = await Staff.findOne({ _id: newStaff._id, schoolId });
    res.status(201).json({
      success: true,
      message: "Staff created successfully",
      staff: staff
    });
  }
  catch (error) {
    console.error("Error creating Staff:", error.message);
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "An account with this email or staff ID already exists."
      });
    }
    res.status(500).json({
      success: false,
      message: "Internal Server Error",
      error: error.message
    });
  }
};

exports.getAllStaff = async (req, res) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  try {
    const staff = await Staff.find({ schoolId }).sort({ createdAt: -1 });
    res.status(200).json({
      success: true,
      staff: staff
    });
  } catch (error) {
    console.error("Error fetching staff:", error);
    res.status(500).json({
      success: false,
      message: "Internal Server Error"
    });
  }
};

exports.getHiringTrend = async (req, res) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  try {
    const requested = Number(req.query.months);
    const months = Number.isFinite(requested) && requested > 0 ? Math.min(requested, 24) : 12;
    const now = new Date();
    const rangeStart = new Date(now.getFullYear(), now.getMonth() - (months - 1), 1);

    const staff = await Staff.find({ schoolId })
      .select("joiningDate createdAt")
      .lean();

    const buckets = [];
    const bucketByKey = new Map();
    for (let i = months - 1; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      const bucket = { month: d.toLocaleString("en", { month: "short" }), hires: 0 };
      buckets.push(bucket);
      bucketByKey.set(key, bucket);
    }

    staff.forEach((doc) => {
      const raw = doc.joiningDate || doc.createdAt;
      if (!raw) return;
      const joined = new Date(raw);
      if (Number.isNaN(joined.getTime()) || joined < rangeStart) return;
      const key = `${joined.getFullYear()}-${String(joined.getMonth() + 1).padStart(2, "0")}`;
      const bucket = bucketByKey.get(key);
      if (bucket) bucket.hires += 1;
    });

    res.status(200).json({ success: true, hiringTrend: buckets });
  } catch (error) {
    console.error("Error building hiring trend:", error);
    res.status(500).json({
      success: false,
      message: "Internal Server Error",
    });
  }
};

exports.getStaffById = async (req, res) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  const { id } = req.params;
  try {
    if (!id) return res.status(404).json({ success: false, message: "ID invalid/missing" });
    const staffDoc = await Staff.findOne({ _id: id, schoolId });
    if (!staffDoc) return res.status(404).json({ success: false, message: "Staff not found" });
    res.status(200).json({ success: true, staff: staffDoc })
  } catch (error) {
    console.error("Error Viewing Staff Profile:", error);
    res.status(500).json({ success: false, message: "Internal Server Error" });
  }
}

exports.updateStaff = async (req, res) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  const { id } = req.params;
  const updateData = req.body;
  try {
    if (!id) return res.status(404).json({ success: false, message: "ID invalid/missing" });
    const existingStaff = await Staff.findOne({ _id: id, schoolId });
    if (!existingStaff) return res.status(404).json({ success: false, message: "Staff not found" });
    const unhashedPassword = updateData.personalInfo?.password || null;
    const rawUpdatedEmail = updateData.personalInfo?.email;
    const normalizedUpdatedEmail = rawUpdatedEmail !== undefined ? normalizeEmail(rawUpdatedEmail) : undefined;
    const existingAuthUser = await User.findOne({ refId: id });
    if (normalizedUpdatedEmail) {
      const userEmailConflict = await findExistingUserForEmail(
        User,
        normalizedUpdatedEmail,
        existingAuthUser?._id
      );
      if (userEmailConflict) {
        return res.status(409).json({
          success: false,
          message: "This email is already registered to another user account.",
        });
      }
      const staffEmailConflict = await Staff.findOne({
        _id: { $ne: id },
        schoolId,
        "personalInfo.email": emailCaseInsensitiveRegex(normalizedUpdatedEmail),
      })
        .select("_id")
        .lean();
      if (staffEmailConflict) {
        return res.status(409).json({
          success: false,
          message: "Another staff member in this school already uses this email.",
        });
      }
    }

    const updateFields = {};
    if (updateData.personalInfo) {
      Object.keys(updateData.personalInfo).forEach(key => {
        if (key === "staffId") return;
        updateFields[`personalInfo.${key}`] =
          key === "email" && normalizedUpdatedEmail !== undefined
            ? normalizedUpdatedEmail
            : updateData.personalInfo[key];
      });
    }
    // Keep top-level profile fields in sync when profile screen sends them.
    if (Object.prototype.hasOwnProperty.call(updateData, "status")) {
      updateFields.status = updateData.status;
    }
    if (Object.prototype.hasOwnProperty.call(updateData, "qualification")) {
      updateFields.qualification = updateData.qualification;
    }
    if (Object.prototype.hasOwnProperty.call(updateData, "experience")) {
      const rawExperience = updateData.experience;
      if (typeof rawExperience === "number") {
        updateFields.experience = rawExperience;
      } else if (typeof rawExperience === "string") {
        const matchedYears = rawExperience.trim().match(/^(\d+)/);
        if (matchedYears) {
          updateFields.experience = Number(matchedYears[1]);
        }
      }
    }
    if (Object.prototype.hasOwnProperty.call(updateData, "joiningDate")) {
      updateFields.joiningDate = updateData.joiningDate;
    }
    if (Object.prototype.hasOwnProperty.call(updateData, "classesAssigned")) {
      updateFields.classesAssigned = updateData.classesAssigned;
    }
    if (Object.prototype.hasOwnProperty.call(updateData, "salaryDetails")) {
      updateFields.salaryDetails = updateData.salaryDetails;
      // Backward compatibility for legacy reads still using top-level payStatus.
      if (Object.prototype.hasOwnProperty.call(updateData.salaryDetails, "paymentStatus")) {
        updateFields.payStatus = updateData.salaryDetails.paymentStatus;
      }
    }
    const updatedStaff = await Staff.findOneAndUpdate({ _id: id, schoolId }, { $set: updateFields }, { new: true, runValidators: false });
    if (!updatedStaff) return res.status(404).json({ success: false, message: "Staff not found" });
    const responseData = {
      ...updatedStaff.toObject(),
      personalInfo: {
        ...updatedStaff.personalInfo,
        password: unhashedPassword || updatedStaff.personalInfo.password
      }
    };

    res.status(200).json({ success: true, message: "Staff updated successfully", staff: responseData });

    // Sync Auth User
    try {
      const user = existingAuthUser || await User.findOne({ refId: id });
      if (user) {
        user.name = updateData.personalInfo?.name || user.name;
        user.email = (normalizedUpdatedEmail || updateData.personalInfo?.username) || user.email;
        if (updateData.personalInfo?.password) {
          user.password = req.body.personalInfo.password;
        }
        await user.save();
      }
    } catch (err) {
      console.error("Auth User sync failed for staff:", err.message);
    }

  } catch (error) {
    console.error("Error in updateStaff:", error);
    res.status(500).json({ success: false, message: "Error updating staff", error: error.message });
  }
}

exports.deleteStaff = async (req, res) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  try {
    const { id } = req.params;
    if (!id) return res.status(404).json({ success: false, message: "ID invalid/missing" });
    const deletedStaff = await Staff.findOneAndDelete({ _id: id, schoolId });
    if (!deletedStaff) return res.status(404).json({ message: "Staff not found" });
    res.json({ message: "Staff deleted successfully" });

    // Cleanup Auth User
    try {
      await require('../../models/User').findOneAndDelete({ refId: id });
    } catch (err) {
      console.error("Auth User cleanup failed for staff:", err.message);
    }

  } catch (error) {
    res.status(500).json({ message: "Error deleting staff", error: error.message });
  }
};

exports.uploadDocument = async (req, res) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  try {
    if (!req.file) return res.status(400).json({ success: false, message: "No file uploaded" });
    const { staffId } = req.body;
    if (!staffId) return res.status(400).json({ success: false, message: "Staff ID is required" });
    const fileUrl = `/uploads/${req.file.filename}`;
    const staff = await Staff.findOne({ _id: staffId, schoolId });
    if (!staff) return res.status(404).json({ success: false, message: "Staff not found" });
    if (!staff.documents) staff.documents = [];
    const documentData = {
      name: req.file.originalname,
      path: fileUrl,
      size: req.file.size,
      uploadedAt: new Date(),
    };
    staff.documents.push(documentData);
    await staff.save();
    const savedDocument = staff.documents[staff.documents.length - 1];
    res.status(201).json({ success: true, message: "Document uploaded successfully", document: savedDocument });
  } catch (error) {
    console.error("Upload error:", error);
    res.status(500).json({ success: false, message: "Server error", error: error.message });
  }
};

exports.getAllDocuments = async (req, res) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  try {
    const { staffId } = req.params;
    const staff = await Staff.findOne({ _id: staffId, schoolId }).select("documents");
    if (!staff) return res.status(404).json({ success: false, message: "Staff not found" });
    res.status(200).json(staff.documents || []);
  } catch (error) {
    console.error("Error fetching documents:", error);
    res.status(500).json({ success: false, message: "Server error", error: error.message });
  }
};

exports.previewDocument = async (req, res) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  try {
    const { filename } = req.params;
    const filePath = safeDocumentPath(filename);
    if (!fs.existsSync(filePath)) return res.status(404).json({ message: "File not found" });
    res.sendFile(filePath);
  } catch (error) {
    res.status(500).json({ message: "Server error", error: error.message });
  }
};

exports.downloadDocument = async (req, res) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  try {
    const { filename } = req.params;
    const filePath = safeDocumentPath(filename);
    if (!fs.existsSync(filePath)) return res.status(404).json({ message: "File not found" });
    res.download(filePath);
  } catch (error) {
    res.status(500).json({ message: "Server error", error: error.message });
  }
};

exports.deleteDocument = async (req, res) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  try {
    const { staffId, documentId } = req.params;
    const staff = await Staff.findOne({ _id: staffId, schoolId });
    if (!staff) return res.status(404).json({ success: false, message: "Staff not found" });

    const targetDocument = staff.documents.id(documentId);
    if (!targetDocument) return res.status(404).json({ success: false, message: "Document not found" });

    if (targetDocument.path) {
      const filename = path.basename(targetDocument.path);
      const filePath = safeDocumentPath(filename);
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    }

    staff.documents.pull({ _id: documentId });
    await staff.save();

    return res.status(200).json({ success: true, message: "Document deleted successfully" });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Server error", error: error.message });
  }
};

exports.getTeacherDashboardStats = async (req, res) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  try {
    const { id } = req.params;
    const teacherId = id || req.user?.refId;
    if (!teacherId) {
      return res.status(400).json({ success: false, message: "Teacher id required" });
    }

    // Tenant boundary: the requested teacher must belong to the authenticated
    // school before it is used as an aggregation key below. A foreign teacherId
    // would otherwise drive every downstream query. Responding 404 (the same
    // shape as getStaffById) also avoids confirming that the id exists in
    // another school.
    const ownedTeacher = await Staff.findOne({ _id: teacherId, schoolId })
      .select("_id")
      .lean();
    if (!ownedTeacher) {
      return res.status(404).json({ success: false, message: "Staff not found" });
    }

    const [ownedClassIds, schoolMessagePartyIds] = await Promise.all([
      getSchoolClassIds(schoolId),
      getSchoolMessagePartyIds(schoolId),
    ]);

    const [assignedClasses, assignments] = await Promise.all([
      // AssignTeacher has no schoolId field in its schema, so it is scoped
      // through its Class ref rather than by a schoolId predicate.
      AssignTeacher.find({
        class: { $in: ownedClassIds },
        $or: [{ teachers: teacherId }, { classTeacher: teacherId }],
      })
        .select("class section classTeacher")
        .populate("class", "name")
        .populate("section", "name"),
      // Assignment has no schoolId either; anchor it to an in-school class.
      Assignment.find({
        teacher: teacherId,
        class: { $in: ownedClassIds },
      }).select("status submissions title"),
    ]);

    const classList = assignedClasses.map((a) => ({
      classId: a._id,
      name: `${(a.class?.name || "").trim()}${a.section ? ` - ${a.section.name}` : ""}`,
      classTeacher: String(a.classTeacher) === String(teacherId),
    }));

    const classSectionPairs = assignedClasses
      .filter((a) => a.class && a.section)
      .map((a) => ({
        class: a.class._id,
        section: a.section._id,
      }));

    const [studentsCount, examsCount, messagesCount, eventsCount] =
      await Promise.all([
        Student.countDocuments(
          classSectionPairs.length
            ? {
              schoolId,
              $or: classSectionPairs.map((p) => ({
                "personalInfo.class": p.class,
                "personalInfo.section": p.section,
              })),
            }
            : { _id: null }
        ),
        // CalendarEvent is school-owned. Both counts are scoped by the
        // schoolId that requireSchool validated from req.user.schoolId above.
        // Two legacy events have no provable owner and are quarantined rather
        // than guessed at, so they are correctly absent from every school's
        // counts.
        CalendarEvent.countDocuments({
          schoolId,
          type: { $in: ["Exam", "exam"] },
          status: "Scheduled",
        }),
        // Message has no schoolId; ownership is proven by requiring both the
        // sender and the receiver to be in-school records.
        Message.countDocuments({
          sender: { $in: schoolMessagePartyIds },
          receiver: { $in: schoolMessagePartyIds },
          $or: [{ sender: teacherId }, { receiver: teacherId }],
        }),
        CalendarEvent.countDocuments({ schoolId, visibility: "Teacher" }),
      ]);

    const assignmentStatus = {
      pending: assignments.filter((a) => a.status === "Active").length,
      submitted: assignments.filter((a) => a.status === "Late Submission").length,
      graded: assignments.filter((a) => a.status === "Pending Review").length,
    };

    // Weekly attendance (Mon → Fri) for current week
    const weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
    const now = new Date();
    const startOfLocalDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const today = startOfLocalDay(now);
    const monday = new Date(today);
    monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
    const tomorrow = new Date(today);
    tomorrow.setDate(today.getDate() + 1);

    const utcMidnight = (d) => new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    const weekStart = utcMidnight(monday);
    const weekEnd = utcMidnight(tomorrow);

    const attendanceRecords = classSectionPairs.length
      ? await Attendance.find({
        date: { $gte: weekStart, $lt: weekEnd },
        $or: classSectionPairs.map((p) => ({
          class: p.class,
          section: p.section,
        })),
      })
        .select("date status")
        .lean()
      : [];

    const isAttended = (r) => r.status === "Present" || r.status === "Late";

    const attendedCount = attendanceRecords.filter(isAttended).length;
    const attendance = attendanceRecords.length
      ? Math.round((attendedCount / attendanceRecords.length) * 100)
      : 0;

    const utcWeekdayNames = [
      "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday",
    ];
    const weeklyAttendance = weekdays.map((d) => {
      const dayRecords = attendanceRecords.filter(
        (r) => utcWeekdayNames[new Date(r.date).getUTCDay()] === d
      );
      const attended = dayRecords.filter(isAttended).length;
      return {
        day: d.slice(0, 3),
        attendance: dayRecords.length ? Math.round((attended / dayRecords.length) * 100) : 0,
      };
    });

    // Today's lectures from timetable
    const todayName = now.toLocaleDateString("en-US", { weekday: "long" });
    const todayLectures = await Timetable.find({ teacher: teacherId, day: todayName })
      .select("class section subject timeFrom timeTo roomNo")
      .populate("class", "name")
      .populate("section", "name")
      .populate("subject", "subjectName")
      .sort({ timeFrom: 1 });

    const todaySchedule = todayLectures.map((t) => ({
      lectureId: t._id,
      timeFrom: t.timeFrom,
      timeTo: t.timeTo,
      subject: t.subject?.subjectName || "N/A",
      roomNo: t.roomNo || "",
      className: `${(t.class?.name || "").trim()}${t.section ? ` - ${t.section.name}` : ""}`,
    }));

    res.status(200).json({
      success: true,
      stats: {
        classes: classList.length,
        classList,
        students: studentsCount,
        assignments: assignments.length,
        assignmentStatus,
        attendance,
        weeklyAttendance,
        exams: examsCount,
        messages: messagesCount,
        events: eventsCount,
        lecturesToday: todaySchedule.length,
        todaySchedule,
      },
    });
  } catch (error) {
    console.error("Error fetching teacher dashboard stats:", error);
    res.status(500).json({ success: false, message: "Internal Server Error" });
  }
};

exports.markStaffAttendance = async (req, res) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  try {
    const { attendanceRecords } = req.body;
    if (!Array.isArray(attendanceRecords)) return res.status(400).json({ success: false, message: "Invalid attendance records" });
    const operations = attendanceRecords.map(record => ({
      updateOne: {
        filter: { staff: record.staff, date: new Date(new Date(record.date).setHours(0, 0, 0, 0)) },
        update: { $set: { status: record.status, note: record.note } },
        upsert: true
      }
    }));
    await StaffAttendance.bulkWrite(operations);
    res.status(200).json({ success: true, message: "Attendance marked successfully" });
  } catch (error) {
    console.error("Error marking staff attendance:", error);
    res.status(500).json({ success: false, message: "Internal Server Error" });
  }
};

exports.getStaffAttendance = async (req, res) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  try {
    const { date, role } = req.query;
    if (!date) return res.status(400).json({ success: false, message: "Date is required" });
    const searchDate = new Date(new Date(date).setHours(0, 0, 0, 0));
    const staffQuery = { schoolId };
    if (role) staffQuery["personalInfo.role"] = role;
    const allStaff = await Staff.find(staffQuery);
    const attendanceRecords = await StaffAttendance.find({
      date: searchDate,
      staff: { $in: allStaff.map(s => s._id) }
    });
    const result = allStaff.map(staff => {
      const attendance = attendanceRecords.find(a => a.staff.toString() === staff._id.toString());
      return {
        _id: staff._id,
        name: staff.personalInfo.name,
        staffId: staff.personalInfo.staffId,
        role: staff.personalInfo.role,
        attendance: attendance ? attendance.status : null,
        note: attendance ? attendance.note : ""
      };
    });
    res.status(200).json({ success: true, attendance: result });
  } catch (error) {
    console.error("Error fetching staff attendance:", error);
    res.status(500).json({ success: false, message: "Internal Server Error" });
  }
};

exports.importStaff = async (req, res) => {
  const schoolId = requireSchool(req, res);
  if (!schoolId) return;
  try {
    const rawData = req.body;
    const staffData = Array.isArray(rawData) ? rawData : (rawData?.staff || []);

    if (!staffData || !Array.isArray(staffData) || staffData.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Invalid data format: expected an array of staff members",
      });
    }

    const results = { imported: [], skipped: [], errors: [] };
    const Role = require('../../models/Role');

    const getVal = (row, keys) => {
      if (!row || typeof row !== "object") return "";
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
      if (row.personalInfo && typeof row.personalInfo === "object") {
        for (const k of keys) {
          if (row.personalInfo[k] !== undefined && row.personalInfo[k] !== null && String(row.personalInfo[k]).trim() !== "") {
            return String(row.personalInfo[k]).trim();
          }
        }
      }
      return "";
    };

    const STAFF_ROLE_MAP = {
      teacher: "Teacher",
      principal: "Principal",
      accountant: "Accountant",
      admin: "Admin",
      hr: "HR",
      other: "Other",
    };

    const seenEmailsInBatch = new Set();

    for (const sData of staffData) {
      try {
        const name = getVal(sData, ["Name", "name", "Staff Name", "Full Name", "StaffName", "staff_name"]);
        const email = normalizeEmail(
          getVal(sData, ["Email", "email", "Email ID", "Email Address", "Contact Email", "ContactEmail", "email_id"])
        );
        const rawRole = getVal(sData, ["Role", "role", "Designation", "Staff Role", "staff_role"]);
        const department = getVal(sData, ["Department", "department", "Dept", "dept"]) || "General";

        if (!name || !email) {
          console.warn(`Import Staff failed: missing name/email for row:`, sData);
          results.errors.push({ name: name || "Unknown", reason: "Name and Email are required" });
          continue;
        }

        if (seenEmailsInBatch.has(email)) {
          results.skipped.push({ name, reason: "Duplicate email in import file" });
          continue;
        }
        seenEmailsInBatch.add(email);

        const roleKey = rawRole ? rawRole.trim().toLowerCase() : "";
        const role = STAFF_ROLE_MAP[roleKey] || "Other";

        const existing = await Staff.findOne({
          "personalInfo.email": emailCaseInsensitiveRegex(email),
          schoolId,
        }).select("_id personalInfo.staffId").lean();
        if (existing) {
          results.skipped.push({ name, reason: `Exists (ID: ${existing.personalInfo?.staffId || existing._id})` });
          continue;
        }

        const existingAuthUser = await findExistingUserForEmail(User, email);
        if (
          existingAuthUser &&
          existingAuthUser.schoolId &&
          String(existingAuthUser.schoolId) === String(schoolId)
        ) {
          results.errors.push({
            name,
            reason: `Email "${email}" is already registered to another user account in this school`,
          });
          continue;
        }
        const sanitizeLoginPart = (v) =>
          String(v == null ? "" : v)
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-+|-+$/g, "");
        const useSyntheticAuthEmail = Boolean(existingAuthUser);

        const password = getVal(sData, ["Password", "password", "Pass", "pass"]) || "default123";
        const rawStatus = getVal(sData, ["Status", "status"]);
        const status = rawStatus && rawStatus.toLowerCase().includes("leave") ? "On Leave" : "Active";

        const rawGender = getVal(sData, ["Gender", "gender"]);
        let gender;
        if (rawGender) {
          if (/^f/i.test(rawGender)) gender = "Female";
          else if (/^m/i.test(rawGender)) gender = "Male";
          else if (/^o/i.test(rawGender)) gender = "Other";
        }

        const mobileNumber = getVal(sData, ["Phone", "phone", "Mobile", "Mobile Number", "Contact", "Contact Number", "mobileNumber"]);
        const qualification = getVal(sData, ["Qualification", "qualification"]);
        const rawExperience = getVal(sData, ["Experience", "experience"]);
        const experience = rawExperience && !Number.isNaN(Number(rawExperience)) ? Number(rawExperience) : undefined;
        const address = getVal(sData, ["Address", "address"]);
        const salary = getVal(sData, ["Salary", "salary"]);
        const assignedRaw = getVal(sData, ["Assigned Classes", "assignedClasses", "Classes", "classes"]);
        const classesAssigned = assignedRaw ? assignedRaw.split(",").map((c) => c.trim()).filter(Boolean) : [];

        let staffId = await generateStaffId(schoolId);
        let username = `${role}_${staffId}`;
        let staffDoc = null;

        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            const personalInfoPayload = {
              name,
              staffId,
              username,
              role,
              department,
              email,
              password,
              ...(gender ? { gender } : {}),
              ...(mobileNumber ? { mobileNumber } : {}),
              ...(address ? { address } : {}),
            };
            staffDoc = await Staff.create({
              personalInfo: personalInfoPayload,
              status,
              schoolId,
              classesAssigned,
              ...(qualification ? { qualification } : {}),
              ...(experience !== undefined ? { experience } : {}),
              ...(salary ? { salaryDetails: { salary } } : {}),
            });
            break;
          } catch (createErr) {
            if (createErr?.code === 11000 && attempt < 2) {
              staffId = await generateStaffId(schoolId);
              username = `${role}_${staffId}_${attempt + 1}`;
              continue;
            }
            throw createErr;
          }
        }

        try {
          let roleName = "staff";
          if (role === "Teacher") roleName = "teacher";
          else if (role === "Admin") roleName = "admin";
          else if (role === "HR") roleName = "hr";

          const roleDoc = await Role.findOne({ name: roleName });
          if (roleDoc) {
            const syntheticStaffLoginEmail = `staff-${sanitizeLoginPart(schoolId)}-${sanitizeLoginPart(staffId)}@staffs.invalid`;
            const authEmail = useSyntheticAuthEmail
              ? syntheticStaffLoginEmail
              : (email || username);
            try {
              await User.create({
                name, email: authEmail, password,
                roleId: roleDoc._id, refId: staffDoc._id, schoolId, status: 'active'
              });
            } catch (dupAuthErr) {
              if (dupAuthErr?.code === 11000 && authEmail !== syntheticStaffLoginEmail) {
                await User.create({
                  name, email: syntheticStaffLoginEmail, password,
                  roleId: roleDoc._id, refId: staffDoc._id, schoolId, status: 'active'
                });
              } else {
                throw dupAuthErr;
              }
            }
          }
          results.imported.push({ _id: staffDoc._id, name, staffId });
        } catch (e) {
          await Staff.findByIdAndDelete(staffDoc._id).catch(() => { });
          console.warn(`Auth creation fail for ${name}:`, e.message);
          results.errors.push({
            name,
            reason:
              e?.code === 11000
                ? `Email "${email}" is already registered to another user account`
                : e.message || "Failed to create login account",
          });
        }
      } catch (rowErr) {
        console.error(`Error processing staff row:`, rowErr.message);
        results.errors.push({ name: getVal(sData, ["Name", "name", "Staff Name"]) || "Unknown", reason: rowErr.message });
      }
    }

    res.status(201).json({ success: true, ...results });
  } catch (err) {
    console.error("Error in importStaff:", err);
    res.status(500).json({ success: false, message: "Import failed", error: err.message });
  }
};
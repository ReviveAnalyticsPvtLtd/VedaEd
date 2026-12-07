const express = require("express");
const router = express.Router();
const attendanceControllers = require("./attendenceController");
const authMiddleware = require("../../middleware/authMiddleware");
const {
  requireModuleEntitlement,
  requireModulePermission,
} = require("../../middleware/permissionMiddleware");

router.use(authMiddleware);
router.use(requireModuleEntitlement("sis"));

// Statistics
router.get("/summary", attendanceControllers.getAttendanceSummary);
router.get("/recent", attendanceControllers.getRecentAttendance);
router.get("/weekly", attendanceControllers.getWeeklyStats); 

// By Class
router.post("/class", requireModulePermission("sis", "create"), attendanceControllers.markClassAttendance); 
router.get("/class/:classId/:sectionId/:date", attendanceControllers.getAttendanceByClass); 
// By Student
router.get("/date/:date", attendanceControllers.getAttendanceByDate);
router.put("/student/:studentId", requireModulePermission("sis", "edit"), attendanceControllers.updateAttendanceByStudent); 
router.get("/student/:studentId", attendanceControllers.getAttendanceByStudent); 

module.exports = router;

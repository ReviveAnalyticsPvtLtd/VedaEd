const express = require('express');
const router = express.Router();
const timeTableControllers = require("./timeTableControllers");
const authMiddleware = require("../../middleware/authMiddleware");
const {
  requireModuleEntitlement,
  requireModulePermission,
} = require("../../middleware/permissionMiddleware");

router.use(authMiddleware);
router.use(requireModuleEntitlement("sis"));

// Existing CRUD endpoints (GET list is still used by teacher timetables).
// The create/update/delete/debug handlers are not used by the current
// timetable UI; their controller code is kept commented out.
// router.post("/", authMiddleware, timeTableControllers.createTimetableEntry);
router.get("/", timeTableControllers.getTimetableEntries);
// router.get("/debug", authMiddleware, timeTableControllers.debugTimetableData);
// router.put("/:id", authMiddleware, timeTableControllers.updateTimetableEntry);
// router.delete("/:id", authMiddleware, timeTableControllers.deleteTimetableEntry);

// New header-based endpoints (Phase 2B)
router.get("/headers", timeTableControllers.getTimetableHeaders);
router.post("/headers", requireModulePermission("sis", "create"), timeTableControllers.createTimetableHeader);
// router.get("/headers/:id", authMiddleware, timeTableControllers.getTimetableHeaderById);
router.post("/headers/:id/copy-from", requireModulePermission("sis", "create"), timeTableControllers.copyTimetableSetup);
// router.get("/headers/:id/audit", authMiddleware, timeTableControllers.getTimetableAuditTrail);
router.get("/headers/:id/export", timeTableControllers.exportTimetableHeader);
router.get("/headers/:id/export/:format", timeTableControllers.exportTimetableHeader);
router.put("/headers/:id/schedule", requireModulePermission("sis", "edit"), timeTableControllers.updateTimetableHeaderSchedule);
router.get("/headers/:id/requirements", timeTableControllers.getTimetableRequirements);
router.put("/headers/:id/requirements", requireModulePermission("sis", "edit"), timeTableControllers.updateTimetableRequirements);
router.get("/headers/:id/entries", timeTableControllers.getTimetableHeaderEntries);
router.put("/headers/:id/entries", requireModulePermission("sis", "edit"), timeTableControllers.replaceTimetableHeaderEntries);
router.put("/headers/:id/status", requireModulePermission("sis", "edit"), timeTableControllers.updateTimetableHeaderStatus);
// router.post("/headers/:id/validate", authMiddleware, timeTableControllers.validateTimetableHeader);
router.post("/headers/:id/publish", requireModulePermission("sis", "edit"), timeTableControllers.publishTimetableHeader);
router.post("/headers/:id/move", requireModulePermission("sis", "edit"), timeTableControllers.moveTimetableAssignment);
router.post("/headers/:id/move-series", requireModulePermission("sis", "edit"), timeTableControllers.moveTimetableSeries);
// router.post("/headers/:id/generate", authMiddleware, timeTableControllers.generateTimetableForHeader);

module.exports = router;
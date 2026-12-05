const express = require("express");
const router = express.Router();
const staffController = require("./staffControllers");
const { uploadSingle } = require("../../middleware/upload");
const authMiddleware = require("../../middleware/authMiddleware");
const {
  requireModuleEntitlement,
  requireModulePermission,
} = require("../../middleware/permissionMiddleware");
console.log("Staff routing loading...");
router.use(authMiddleware);
router.use(requireModuleEntitlement(["sis", "hr"], { mode: "any" }));
// Staff CRUD
router.post("/", requireModulePermission(["sis", "hr"], "create", { mode: "any" }), staffController.createStaff);         // Create staff member
router.get("/", staffController.getAllStaff);          // Get all staff
router.get("/next-id", staffController.getNextStaffIdPreview); // Get next staff id preview
router.get("/hiring-trend", staffController.getHiringTrend); // Monthly hiring trend (must be before /:id)
router.post("/import", requireModulePermission(["sis", "hr"], "create", { mode: "any" }), staffController.importStaff);
router.get("/:id", staffController.getStaffById);      // Get staff by ID
router.get("/:id/dashboard-stats", staffController.getTeacherDashboardStats); // Teacher dashboard stats

router.put("/:id", requireModulePermission(["sis", "hr"], "edit", { mode: "any" }), staffController.updateStaff);       // Update staff details
router.delete("/:id", requireModulePermission(["sis", "hr"], "delete", { mode: "any" }), staffController.deleteStaff);// Delete staff

// Staff Attendance
router.post("/attendance/bulk", authMiddleware, staffController.markStaffAttendance);
router.get("/attendance/list", authMiddleware, staffController.getStaffAttendance);

// Staff Leave
router.get("/leave/policy", authMiddleware, staffController.getLeavePolicy);
router.put("/leave/policy", authMiddleware, staffController.updateLeavePolicy);
router.get("/leave/balance", authMiddleware, staffController.getMyLeaveBalance);
router.post("/leave/apply", authMiddleware, staffController.applyStaffLeave);
router.get("/leave/my-requests", authMiddleware, staffController.getMyStaffLeaveRequests);
router.put("/leave/my-requests/:id", authMiddleware, staffController.updateMyStaffLeaveRequest);
router.get("/leave/requests", authMiddleware, staffController.getStaffLeaveRequests);
router.put("/leave/:id/cancel", authMiddleware, staffController.cancelApprovedLeave);
router.put("/leave/:id", authMiddleware, staffController.updateStaffLeaveStatus);

// Staff Payroll
router.get("/payroll/list", authMiddleware, staffController.getStaffPayroll);
router.get("/payroll/trend", authMiddleware, staffController.getPayrollTrend); // Monthly payroll totals (no seeding)
router.put("/payroll/:id", authMiddleware, staffController.updateStaffPayroll);

// Staff Authentication
// router.post("/login", staffController.loginStaff);     // Staff login
// router.post("/logout", staffController.logoutStaff);   // Staff logout

// Salary Management
// router.get("/:id/salary", staffController.getSalaryDetails);   // Get salary info
// router.put("/:id/salary", staffController.updateSalaryDetails);// Update salary

// Profile Management
// router.put("/:id/profile", staffController.updateProfile);     // Update contact/image
// router.put("/:id/password", staffController.updatePassword);   // Change password

// Document Management
router.post("/upload", authMiddleware, uploadSingle("file"), staffController.uploadDocument);
router.get("/documents/:staffId", authMiddleware, staffController.getAllDocuments);
router.get("/preview/:filename", authMiddleware, staffController.previewDocument);
router.get("/download/:filename", authMiddleware, staffController.downloadDocument);
router.delete("/documents/:staffId/:documentId", authMiddleware, staffController.deleteDocument);

module.exports = router;

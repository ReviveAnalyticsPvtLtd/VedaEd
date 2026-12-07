const express = require('express');
const router = express.Router();
const assignTeacherController = require('./assignTeacherControllers');
const authMiddleware = require('../../middleware/authMiddleware');
const {
  requireModuleEntitlement,
  requireModulePermission,
} = require('../../middleware/permissionMiddleware');

router.use(authMiddleware);
router.use(requireModuleEntitlement('sis'));

// CRUD Routes for Subjects
router.get("/", assignTeacherController.getAllAssignedTeachers );
router.post("/", requireModulePermission('sis', 'create'), assignTeacherController.assignTeachers );
router.put("/:id", requireModulePermission('sis', 'edit'), assignTeacherController.updateAssignTeacher);
router.delete("/:id", requireModulePermission('sis', 'delete'), assignTeacherController.deleteAssignTeachers);

module.exports = router;
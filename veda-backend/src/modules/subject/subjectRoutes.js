const express = require('express');
const router = express.Router();
const subjectController = require('./subjectController');
const authMiddleware = require('../../middleware/authMiddleware');
const {
  requireModuleEntitlement,
  requireModulePermission,
} = require('../../middleware/permissionMiddleware');

router.use(authMiddleware);
router.use(requireModuleEntitlement('sis'));

// CRUD Routes for Subjects
router.get("/", subjectController.getSubjects);
// router.get("/:id", subjectController.getSubjectById);
router.post("/", requireModulePermission('sis', 'create'), subjectController.createSubject);
router.put("/:id", requireModulePermission('sis', 'edit'), subjectController.updateSubject);
router.delete("/:id", requireModulePermission('sis', 'delete'), subjectController.deleteSubject);

module.exports = router;
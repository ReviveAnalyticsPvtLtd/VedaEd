const express = require('express');
const router = express.Router();
const subGroupController = require('./subGroupController');
const authMiddleware = require('../../middleware/authMiddleware');
const {
  requireModuleEntitlement,
  requireModulePermission,
} = require('../../middleware/permissionMiddleware');

router.use(authMiddleware);
router.use(requireModuleEntitlement('sis'));

// CRUD Routes for Subjects
router.get("/", subGroupController.getAllSubjectGroups);
router.post("/", requireModulePermission('sis', 'create'), subGroupController.createSubjectGroup);
router.put("/:id", requireModulePermission('sis', 'edit'), subGroupController.updateSubjectGroup);
router.delete("/:id", requireModulePermission('sis', 'delete'), subGroupController.deleteSubjectGroup);
router.get("/:id", subGroupController.getSubjectGroupById);
module.exports = router;
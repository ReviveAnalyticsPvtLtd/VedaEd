const express = require("express");
const router = express.Router();
const authMiddleware = require("../../middleware/authMiddleware");
const {
  requireModuleEntitlement,
  requireModulePermission,
} = require("../../middleware/permissionMiddleware");
const sectionController = require('./sectionController');

router.use(authMiddleware);
router.use(requireModuleEntitlement("sis"));

router.post('/', requireModulePermission("sis", "create"), sectionController.createSection);
router.get('/', sectionController.getSections); // Changed from getAllSections to getSections
router.delete("/:id", requireModulePermission("sis", "delete"), sectionController.deleteSection);

module.exports = router;

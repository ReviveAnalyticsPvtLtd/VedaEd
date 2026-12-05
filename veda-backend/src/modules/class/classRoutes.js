const express = require("express");
const router = express.Router();
const authMiddleware = require("../../middleware/authMiddleware");
const {
  requireModuleEntitlement,
  requireModulePermission,
} = require("../../middleware/permissionMiddleware");
const classController = require("./classController");

router.use(authMiddleware);
router.use(requireModuleEntitlement("sis"));

// CRUD Routes for Classes
router.get("/", classController.getClasses);        // GET all classes
router.get("/:id", classController.getClassById ); // use it to display the list on Ui jaha class cards ke form me show ho rha, proper class teacher and sections isme mil jayega 
router.get("/:classId/sections/:sectionId", classController.getClassByIdAndSection);   // GET class by id and section
router.post("/", requireModulePermission("sis", "create"), classController.createClass);      // POST new class
router.put("/:id", requireModulePermission("sis", "edit"), classController.updateClass);    // PUT update class
router.delete("/:id", requireModulePermission("sis", "delete"), classController.deleteClass); // DELETE class

module.exports = router;

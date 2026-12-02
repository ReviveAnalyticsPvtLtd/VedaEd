const express = require("express");
const router = express.Router();
const gradebookController = require("./gradebookController");
const authMiddleware = require("../../middleware/authMiddleware");
const { requireModuleEntitlement } = require("../../middleware/permissionMiddleware");

router.use(authMiddleware);
router.use(requireModuleEntitlement("gradebook"));

router.post("/save", authMiddleware, gradebookController.saveMarks);
router.get("/marks", authMiddleware, gradebookController.getMarks);
router.get("/students", authMiddleware, gradebookController.getStudentsForGradebook);

module.exports = router;

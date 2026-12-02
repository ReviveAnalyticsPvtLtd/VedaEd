const express = require('express');
const router = express.Router();
const parentRouter = require("./parentControllers");
const { uploadSingle } = require("../../middleware/upload");
const authMiddleware = require("../../middleware/authMiddleware");
const {
  requireModuleEntitlement,
  requireModulePermission,
} = require("../../middleware/permissionMiddleware");

router.use(authMiddleware);
router.use(requireModuleEntitlement(["sis", "students"], { mode: "any" }));

router.post("/", requireModulePermission(["students", "sis"], "create", { mode: "any" }), parentRouter.createParents);
router.get("/", parentRouter.getAllParents);
router.get("/next-id", parentRouter.getNextParentId);
router.post("/import", requireModulePermission(["students", "sis"], "create", { mode: "any" }), parentRouter.importParents);
router.post(
  "/:id/profile-photo",
  requireModulePermission(["students", "sis"], "edit", { mode: "any" }),
  uploadSingle("file"),
  parentRouter.uploadProfilePhoto
);
router.get("/:id", parentRouter.getParentbyId); // single parent profile view 
router.get("/:id/dashboard-stats", parentRouter.getParentDashboardStats);
router.put("/:id", requireModulePermission(["students", "sis"], "edit", { mode: "any" }), parentRouter.updateParent);
router.delete("/:id", requireModulePermission(["students", "sis"], "delete", { mode: "any" }), parentRouter.deleteParentById);

// Document Management
router.post("/upload", authMiddleware, uploadSingle("file"), parentRouter.uploadDocument);
router.get("/documents/:parentId", authMiddleware, parentRouter.getAllDocuments);
router.get("/preview/:filename", authMiddleware, parentRouter.previewDocument);
router.get("/download/:filename", authMiddleware, parentRouter.downloadDocument);
router.delete("/documents/:parentId/:documentId", authMiddleware, parentRouter.deleteDocument);

module.exports = router;
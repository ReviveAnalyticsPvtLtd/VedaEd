const express = require("express");
const router = express.Router();

const authMiddleware = require("../../middleware/authMiddleware");
const requireSchoolContext = require("../../middleware/requireSchoolContext");
const permissionMiddleware = require("../../middleware/permissionMiddleware");
const { requireComplianceAdminScope } = require("./complianceTenant");
const { uploadSingleDocument } = require("./complianceUpload");
const requirementController = require("./complianceRequirementController");
const documentController = require("./complianceDocumentController");
const inspectionController = require("./complianceInspectionController");
const renewalController = require("./complianceRenewalController");
const overviewController = require("./complianceOverviewController");

router.use(authMiddleware);
router.use(requireSchoolContext);
router.use(requireComplianceAdminScope);

router.get(
  "/meta",
  permissionMiddleware("view_compliance"),
  requirementController.getComplianceMeta
);

// Overview dashboard. Read-only aggregation across Requirements, Documents,
// Inspections and Renewals; every status comes from complianceStatusService.
router.get(
  "/overview",
  permissionMiddleware("view_compliance"),
  overviewController.getOverview
);

// Requirements
router.get(
  "/requirements",
  permissionMiddleware("view_compliance"),
  requirementController.listRequirements
);
router.post(
  "/requirements",
  permissionMiddleware("create_compliance"),
  requirementController.createRequirement
);
router.get(
  "/requirements/:id",
  permissionMiddleware("view_compliance"),
  requirementController.getRequirement
);
router.put(
  "/requirements/:id",
  permissionMiddleware("edit_compliance"),
  requirementController.updateRequirement
);
router.delete(
  "/requirements/:id",
  permissionMiddleware("delete_compliance"),
  requirementController.archiveRequirement
);
router.patch(
  "/requirements/:id/override",
  permissionMiddleware("edit_compliance"),
  requirementController.setNotApplicableOverride
);

// Inspections. The optional requirement link is validated against the same
// school by the controller; deletion is soft.
router.get(
  "/inspections",
  permissionMiddleware("view_compliance"),
  inspectionController.listInspections
);
router.post(
  "/inspections",
  permissionMiddleware("create_compliance"),
  inspectionController.createInspection
);
router.get(
  "/inspections/:id",
  permissionMiddleware("view_compliance"),
  inspectionController.getInspection
);
router.put(
  "/inspections/:id",
  permissionMiddleware("edit_compliance"),
  inspectionController.updateInspection
);
router.delete(
  "/inspections/:id",
  permissionMiddleware("delete_compliance"),
  inspectionController.deleteInspection
);

// Renewals. The collection is the audit trail; only the current cycle can be
// edited or soft-deleted.
router.get(
  "/renewals",
  permissionMiddleware("view_compliance"),
  renewalController.listRenewals
);
router.get(
  "/requirements/:id/renewals",
  permissionMiddleware("view_compliance"),
  renewalController.listRequirementRenewals
);
router.post(
  "/requirements/:id/renewals",
  permissionMiddleware("create_compliance"),
  renewalController.createRenewal
);
router.get(
  "/renewals/:id",
  permissionMiddleware("view_compliance"),
  renewalController.getRenewal
);
router.put(
  "/renewals/:id",
  permissionMiddleware("edit_compliance"),
  renewalController.updateRenewal
);
router.delete(
  "/renewals/:id",
  permissionMiddleware("delete_compliance"),
  renewalController.deleteRenewal
);

// Documents. Permission runs before Multer so an unauthorised caller cannot
// write a file. Files are stored privately and only served by /download.
router.get(
  "/documents",
  permissionMiddleware("view_compliance"),
  documentController.listDocuments
);
router.post(
  "/documents",
  permissionMiddleware("create_compliance"),
  uploadSingleDocument("file"),
  documentController.createDocument
);
router.get(
  "/documents/:id/download",
  permissionMiddleware("view_compliance"),
  documentController.downloadDocument
);
router.get(
  "/documents/:id",
  permissionMiddleware("view_compliance"),
  documentController.getDocument
);
router.put(
  "/documents/:id",
  permissionMiddleware("edit_compliance"),
  uploadSingleDocument("file"),
  documentController.updateDocument
);
router.delete(
  "/documents/:id",
  permissionMiddleware("delete_compliance"),
  documentController.deleteDocument
);

module.exports = router;

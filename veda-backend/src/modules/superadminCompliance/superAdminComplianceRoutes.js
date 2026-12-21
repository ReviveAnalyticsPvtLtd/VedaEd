const express = require("express");

const authMiddleware = require("../../middleware/authMiddleware");
const requireSuperAdmin = require("../../middleware/requireSuperAdminMiddleware");

const ruleController = require("./superAdminComplianceRuleController");
const templateController = require("./superAdminComplianceTemplateController");
const overviewController = require("./superAdminComplianceOverviewController");

const router = express.Router();

router.use(authMiddleware, requireSuperAdmin);

router.get("/meta", overviewController.getMeta);
router.get("/overview", overviewController.getOverview);

// Rules. Rules are created as Draft; activation is explicit.
router.get("/rules", ruleController.listRules);
router.post("/rules", ruleController.createRule);
router.get("/rules/:id/applicability", ruleController.getApplicability);
router.put("/rules/:id/applicability", ruleController.updateApplicability);
router.get("/rules/:id", ruleController.getRule);
router.put("/rules/:id", ruleController.updateRule);
router.patch("/rules/:id/status", ruleController.updateRuleStatus);

// Applicability list for the dedicated Super Admin tab.
router.get("/applicability", ruleController.listApplicability);

// Templates. There is no delete endpoint: templates are deactivated instead so
// historical assignments remain auditable.
router.get("/templates", templateController.listTemplates);
router.post("/templates", templateController.createTemplate);
router.get("/templates/:id", templateController.getTemplate);
router.put("/templates/:id", templateController.updateTemplate);
router.patch("/templates/:id/status", templateController.updateTemplateStatus);

module.exports = router;

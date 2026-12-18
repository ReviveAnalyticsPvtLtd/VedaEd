const School = require("../../models/School");
const ComplianceRule = require("./superAdminComplianceRuleModel");
const ComplianceTemplate = require("./superAdminComplianceTemplateModel");
const ComplianceRequirement = require("../compliance/complianceRequirementModel");
const ComplianceDocument = require("../compliance/complianceDocumentModel");
const {
  computeRequirementStatus,
} = require("../compliance/complianceStatusService");
const { sendError } = require("../compliance/complianceErrors");
const {
  RULE_SOURCES,
  RULE_CATEGORIES,
  RULE_STATUSES,
  RENEWAL_FREQUENCIES,
  APPLICABILITY_SCOPES,
  BOARDS,
  SCHOOL_TYPES,
  FACILITIES,
  TEMPLATE_STATUSES,
  INDIAN_STATES,
} = require("./superAdminComplianceConstants");
exports.getMeta = async (req, res) => {
  return res.status(200).json({
    success: true,
    data: {
      sources: RULE_SOURCES,
      categories: RULE_CATEGORIES,
      ruleStatuses: RULE_STATUSES,
      renewalFrequencies: RENEWAL_FREQUENCIES,
      applicabilityScopes: APPLICABILITY_SCOPES,
      boards: BOARDS,
      states: INDIAN_STATES,
      schoolTypes: SCHOOL_TYPES,
      facilities: FACILITIES,
      templateStatuses: TEMPLATE_STATUSES,
    },
  });
};

const increment = (bucket, key) => {
  bucket[key] = (bucket[key] || 0) + 1;
};

// GET /api/superadmin/compliance/overview
exports.getOverview = async (req, res) => {
  try {
    const [rules, templates, totalSchools] = await Promise.all([
      ComplianceRule.find({})
        .select("_id name status category source applicability")
        .lean(),
      ComplianceTemplate.find({}).select("_id status ruleIds").lean(),
      School.countDocuments({}),
    ]);

    const ruleById = new Map(rules.map((rule) => [String(rule._id), rule]));
    const ruleCounts = { total: rules.length, active: 0, draft: 0, inactive: 0 };
    const applicabilityCounts = {
      allSchools: 0,
      board: 0,
      state: 0,
      facility: 0,
    };

    for (const rule of rules) {
      increment(ruleCounts, String(rule.status || "").toLowerCase());
      const scope = rule.applicability?.scope || "All Schools";
      if (scope === "All Schools") applicabilityCounts.allSchools += 1;
      if (scope === "Board") applicabilityCounts.board += 1;
      if (scope === "State") applicabilityCounts.state += 1;
      if (scope === "Facility") applicabilityCounts.facility += 1;
    }

    const templateCounts = { total: templates.length, active: 0, inactive: 0 };
    const activeRuleIds = new Set(
      rules.filter((rule) => rule.status === "Active").map((rule) => String(rule._id))
    );
    const activeTemplateRuleIds = new Set();
    const inactiveRuleIdsInActiveTemplates = new Set();

    for (const template of templates) {
      if (template.status === "Active") {
        templateCounts.active += 1;
      } else {
        templateCounts.inactive += 1;
      }

      if (template.status !== "Active") continue;
      for (const ruleId of template.ruleIds || []) {
        const key = String(ruleId);
        activeTemplateRuleIds.add(key);
        const rule = ruleById.get(key);
        if (!rule || rule.status !== "Active") {
          inactiveRuleIdsInActiveTemplates.add(key);
        }
      }
    }

    const activeRulesUsedByActiveTemplates = [...activeTemplateRuleIds].filter(
      (ruleId) => activeRuleIds.has(ruleId)
    ).length;

    const [requirements, documentRows] = await Promise.all([
      ComplianceRequirement.find({ isArchived: false })
        .select("_id schoolId overrideStatus expiryDate")
        .lean(),
      ComplianceDocument.aggregate([
        {
          $match: {
            isCurrent: true,
            deletedAt: null,
          },
        },
        {
          $group: {
            _id: "$requirementId",
            count: { $sum: 1 },
          },
        },
      ]),
    ]);

    const documentCountByRequirement = new Map(
      documentRows.map((row) => [String(row._id), row.count])
    );
    const requirementCounts = {
      total: requirements.length,
      compliant: 0,
      dueSoon: 0,
      missing: 0,
      expired: 0,
      notApplicable: 0,
    };
    const schoolsWithRequirements = new Set();
    const now = new Date();

    for (const requirement of requirements) {
      schoolsWithRequirements.add(String(requirement.schoolId));
      const statusInfo = computeRequirementStatus({
        overrideStatus: requirement.overrideStatus,
        hasCurrentDocument:
          (documentCountByRequirement.get(String(requirement._id)) || 0) > 0,
        expiryDate: requirement.expiryDate,
        now,
      });

      switch (statusInfo.status) {
        case "Compliant":
          requirementCounts.compliant += 1;
          break;
        case "Due Soon":
          requirementCounts.dueSoon += 1;
          break;
        case "Expired":
          requirementCounts.expired += 1;
          break;
        case "Not Applicable":
          requirementCounts.notApplicable += 1;
          break;
        default:
          requirementCounts.missing += 1;
      }
    }

    return res.status(200).json({
      success: true,
      data: {
        framework: {
          rules: ruleCounts,
          templates: templateCounts,
          applicability: applicabilityCounts,
          usage: {
            activeRules: ruleCounts.active,
            activeRulesUsedByActiveTemplates,
            unusedActiveRules: Math.max(
              0,
              ruleCounts.active - activeRulesUsedByActiveTemplates
            ),
            activeTemplates: templateCounts.active,
            inactiveRulesInActiveTemplates:
              inactiveRuleIdsInActiveTemplates.size,
          },
        },
        platform: {
          schools: {
            total: totalSchools,
            withRequirements: schoolsWithRequirements.size,
          },
          requirements: requirementCounts,
        },
        generatedAt: new Date().toISOString(),
      },
    });
  } catch (error) {
    return sendError(res, error, "Super Admin compliance overview error");
  }
};

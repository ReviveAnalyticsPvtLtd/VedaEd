const ComplianceRule = require("./superAdminComplianceRuleModel");
const ComplianceTemplate = require("./superAdminComplianceTemplateModel");
const {
  ComplianceValidationError,
  hasOwn,
  toObjectId,
  escapeRegex,
} = require("../compliance/complianceValidation");
const { sendError } = require("../compliance/complianceErrors");
const {
  RULE_SOURCES,
  RULE_CATEGORIES,
  RULE_STATUSES,
  APPLICABILITY_SCOPES,
} = require("./superAdminComplianceConstants");
const {
  buildRuleFields,
  buildApplicabilityFields,
  assertUniqueRuleName,
  pageParams,
} = require("./superAdminComplianceValidation");
const {
  serializeRule,
  serializeApplicability,
} = require("./superAdminComplianceSerializers");

const SORTABLE_FIELDS = new Set([
  "createdAt",
  "updatedAt",
  "name",
  "source",
  "category",
  "status",
]);

const ruleNotFound = (res) =>
  res.status(404).json({
    success: false,
    code: "NOT_FOUND",
    message: "Compliance rule not found.",
  });

const validateFilter = (value, allowed, field) => {
  if (value !== undefined && value !== "All" && !allowed.includes(value)) {
    throw new ComplianceValidationError(
      `${field} must be one of: All, ${allowed.join(", ")}.`
    );
  }
};

const buildRuleQuery = (query = {}) => {
  const {
    search = "",
    source = "All",
    category = "All",
    status = "All",
    scope = "All",
  } = query;

  validateFilter(source, RULE_SOURCES, "source");
  validateFilter(category, RULE_CATEGORIES, "category");
  validateFilter(status, RULE_STATUSES, "status");
  validateFilter(scope, APPLICABILITY_SCOPES, "scope");

  const filter = {};
  if (source !== "All") filter.source = source;
  if (category !== "All") filter.category = category;
  if (status !== "All") filter.status = status;
  if (scope !== "All") filter["applicability.scope"] = scope;

  const term = String(search || "").trim();
  if (term) {
    const pattern = new RegExp(escapeRegex(term), "i");
    filter.$or = [{ name: pattern }, { description: pattern }];
  }

  return filter;
};

const sortOptions = (query = {}) => {
  const sort = SORTABLE_FIELDS.has(query.sort) ? query.sort : "updatedAt";
  const order = String(query.order || "desc").toLowerCase() === "asc" ? 1 : -1;
  return { [sort]: order, _id: -1 };
};

// GET /api/superadmin/compliance/rules
exports.listRules = async (req, res) => {
  try {
    const filter = buildRuleQuery(req.query);
    const { page, limit, skip } = pageParams(req.query);

    const [total, rules] = await Promise.all([
      ComplianceRule.countDocuments(filter),
      ComplianceRule.find(filter)
        .sort(sortOptions(req.query))
        .skip(skip)
        .limit(limit)
        .lean(),
    ]);

    return res.status(200).json({
      success: true,
      data: rules.map(serializeRule),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 0,
      },
    });
  } catch (error) {
    return sendError(res, error, "List platform compliance rules error");
  }
};

// GET /api/superadmin/compliance/rules/:id
exports.getRule = async (req, res) => {
  try {
    const id = toObjectId(req.params.id, "rule id");
    const rule = await ComplianceRule.findById(id).lean();
    if (!rule) return ruleNotFound(res);

    return res.status(200).json({
      success: true,
      data: serializeRule(rule),
    });
  } catch (error) {
    return sendError(res, error, "Get platform compliance rule error");
  }
};

// POST /api/superadmin/compliance/rules
exports.createRule = async (req, res) => {
  try {
    const fields = buildRuleFields(req.body || {});
    await assertUniqueRuleName(ComplianceRule, fields.name);

    const rule = await ComplianceRule.create({
      ...fields,
      // Rules always enter the library as Draft. Activation is an explicit step
      // after applicability is defined. Client-supplied status/createdBy is
      // never trusted.
      status: "Draft",
      createdBy: req.user.userId || null,
      updatedBy: req.user.userId || null,
    });

    return res.status(201).json({
      success: true,
      message: "Compliance rule created.",
      data: serializeRule(rule.toObject()),
    });
  } catch (error) {
    return sendError(res, error, "Create platform compliance rule error");
  }
};

// PUT /api/superadmin/compliance/rules/:id
exports.updateRule = async (req, res) => {
  try {
    const id = toObjectId(req.params.id, "rule id");
    const fields = buildRuleFields(req.body || {}, { partial: true });
    if (!Object.keys(fields).length) {
      throw new ComplianceValidationError("No editable fields were provided.");
    }

    if (hasOwn(fields, "name")) {
      await assertUniqueRuleName(ComplianceRule, fields.name, id);
    }

    const updated = await ComplianceRule.findOneAndUpdate(
      { _id: id },
      { $set: { ...fields, updatedBy: req.user.userId || null } },
      { new: true, runValidators: true }
    ).lean();

    if (!updated) return ruleNotFound(res);

    return res.status(200).json({
      success: true,
      message: "Compliance rule updated.",
      data: serializeRule(updated),
    });
  } catch (error) {
    return sendError(res, error, "Update platform compliance rule error");
  }
};

// PATCH /api/superadmin/compliance/rules/:id/status
exports.updateRuleStatus = async (req, res) => {
  try {
    const id = toObjectId(req.params.id, "rule id");
    const nextStatus = req.body?.status;
    if (!nextStatus || !RULE_STATUSES.includes(nextStatus)) {
      throw new ComplianceValidationError(
        `status must be one of: ${RULE_STATUSES.join(", ")}.`
      );
    }

    const updated = await ComplianceRule.findOneAndUpdate(
      { _id: id },
      { $set: { status: nextStatus, updatedBy: req.user.userId || null } },
      { new: true, runValidators: true }
    ).lean();

    if (!updated) return ruleNotFound(res);

    const activeTemplatesUsingRule = await ComplianceTemplate.countDocuments({
      status: "Active",
      ruleIds: updated._id,
    });

    return res.status(200).json({
      success: true,
      message: `Compliance rule ${nextStatus.toLowerCase()}.`,
      data: serializeRule(updated),
      meta: { activeTemplatesUsingRule },
    });
  } catch (error) {
    return sendError(res, error, "Update platform compliance rule status error");
  }
};

// GET /api/superadmin/compliance/rules/:id/applicability
exports.getApplicability = async (req, res) => {
  try {
    const id = toObjectId(req.params.id, "rule id");
    const rule = await ComplianceRule.findById(id).lean();
    if (!rule) return ruleNotFound(res);

    return res.status(200).json({
      success: true,
      data: serializeApplicability(rule),
    });
  } catch (error) {
    return sendError(res, error, "Get rule applicability error");
  }
};

// PUT /api/superadmin/compliance/rules/:id/applicability
exports.updateApplicability = async (req, res) => {
  try {
    const id = toObjectId(req.params.id, "rule id");
    const rule = await ComplianceRule.findById(id);
    if (!rule) return ruleNotFound(res);

    const raw =
      req.body?.applicability && typeof req.body.applicability === "object"
        ? req.body.applicability
        : req.body || {};
    const fields = buildApplicabilityFields(raw);

    const current = rule.applicability?.toObject
      ? rule.applicability.toObject()
      : rule.applicability || {};
    rule.applicability = { ...current, ...fields };
    rule.updatedBy = req.user.userId || null;
    await rule.save();

    return res.status(200).json({
      success: true,
      message: "Rule applicability saved.",
      data: serializeApplicability(rule.toObject()),
    });
  } catch (error) {
    return sendError(res, error, "Update rule applicability error");
  }
};

// GET /api/superadmin/compliance/applicability
exports.listApplicability = async (req, res) => {
  try {
    const filter = buildRuleQuery(req.query);
    const { page, limit, skip } = pageParams(req.query);

    const [total, rules] = await Promise.all([
      ComplianceRule.countDocuments(filter),
      ComplianceRule.find(filter)
        .sort(sortOptions(req.query))
        .skip(skip)
        .limit(limit)
        .lean(),
    ]);

    return res.status(200).json({
      success: true,
      data: rules.map(serializeApplicability),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 0,
      },
    });
  } catch (error) {
    return sendError(res, error, "List rule applicability error");
  }
};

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
  BOARDS,
  SCHOOL_TYPES,
  TEMPLATE_STATUSES,
} = require("./superAdminComplianceConstants");
const {
  buildTemplateFields,
  assertUniqueTemplateName,
  pageParams,
} = require("./superAdminComplianceValidation");
const { serializeTemplate } = require("./superAdminComplianceSerializers");

const SORTABLE_FIELDS = new Set([
  "createdAt",
  "updatedAt",
  "name",
  "board",
  "schoolType",
  "status",
]);

const templateNotFound = (res) =>
  res.status(404).json({
    success: false,
    code: "NOT_FOUND",
    message: "Compliance template not found.",
  });

const validateFilter = (value, allowed, field) => {
  if (value !== undefined && value !== "All" && !allowed.includes(value)) {
    throw new ComplianceValidationError(
      `${field} must be one of: All, ${allowed.join(", ")}.`
    );
  }
};

const sortOptions = (query = {}) => {
  const sort = SORTABLE_FIELDS.has(query.sort) ? query.sort : "updatedAt";
  const order = String(query.order || "desc").toLowerCase() === "asc" ? 1 : -1;
  return { [sort]: order, _id: -1 };
};

const loadRuleMap = async (ruleIds = []) => {
  const ids = [...new Set(ruleIds.map(String))];
  if (!ids.length) return new Map();

  const rules = await ComplianceRule.find({ _id: { $in: ids } })
    .select("_id name source category status")
    .lean();
  return new Map(rules.map((rule) => [String(rule._id), rule]));
};

const assertSelectableRules = async (ruleIds = []) => {
  const rules = await ComplianceRule.find({ _id: { $in: ruleIds } })
    .select("_id name status")
    .lean();

  if (rules.length !== ruleIds.length) {
    throw new ComplianceValidationError(
      "One or more selected rules do not exist.",
      "INVALID_RULE_REFERENCE"
    );
  }

  const inactive = rules.filter((rule) => rule.status === "Inactive");
  if (inactive.length) {
    throw new ComplianceValidationError(
      `Inactive rules cannot be added to a template: ${inactive
        .map((rule) => rule.name)
        .join(", ")}.`,
      "INACTIVE_RULE_REFERENCE"
    );
  }

  return rules;
};

// GET /api/superadmin/compliance/templates
exports.listTemplates = async (req, res) => {
  try {
    const {
      search = "",
      board = "All",
      schoolType = "All",
      status = "All",
    } = req.query;

    validateFilter(board, BOARDS, "board");
    validateFilter(schoolType, SCHOOL_TYPES, "schoolType");
    validateFilter(status, TEMPLATE_STATUSES, "status");

    const filter = {};
    if (board !== "All") filter.board = board;
    if (schoolType !== "All") filter.schoolType = schoolType;
    if (status !== "All") filter.status = status;

    const term = String(search || "").trim();
    if (term) {
      filter.name = new RegExp(escapeRegex(term), "i");
    }

    const { page, limit, skip } = pageParams(req.query);
    const [total, templates] = await Promise.all([
      ComplianceTemplate.countDocuments(filter),
      ComplianceTemplate.find(filter)
        .sort(sortOptions(req.query))
        .skip(skip)
        .limit(limit)
        .lean(),
    ]);

    const ruleMap = await loadRuleMap(
      templates.flatMap((template) => template.ruleIds || [])
    );

    return res.status(200).json({
      success: true,
      data: templates.map((template) => serializeTemplate(template, ruleMap)),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 0,
      },
    });
  } catch (error) {
    return sendError(res, error, "List compliance templates error");
  }
};

// GET /api/superadmin/compliance/templates/:id
exports.getTemplate = async (req, res) => {
  try {
    const id = toObjectId(req.params.id, "template id");
    const template = await ComplianceTemplate.findById(id).lean();
    if (!template) return templateNotFound(res);

    const ruleMap = await loadRuleMap(template.ruleIds || []);
    return res.status(200).json({
      success: true,
      data: serializeTemplate(template, ruleMap),
    });
  } catch (error) {
    return sendError(res, error, "Get compliance template error");
  }
};

// POST /api/superadmin/compliance/templates
exports.createTemplate = async (req, res) => {
  try {
    const fields = buildTemplateFields(req.body || {});
    await assertUniqueTemplateName(ComplianceTemplate, fields.name);
    await assertSelectableRules(fields.ruleIds || []);

    const template = await ComplianceTemplate.create({
      ...fields,
      status: "Active",
      createdBy: req.user.userId || null,
      updatedBy: req.user.userId || null,
    });

    const ruleMap = await loadRuleMap(template.ruleIds);
    return res.status(201).json({
      success: true,
      message: "Compliance template created.",
      data: serializeTemplate(template.toObject(), ruleMap),
    });
  } catch (error) {
    return sendError(res, error, "Create compliance template error");
  }
};

// PUT /api/superadmin/compliance/templates/:id
exports.updateTemplate = async (req, res) => {
  try {
    const id = toObjectId(req.params.id, "template id");
    const fields = buildTemplateFields(req.body || {}, { partial: true });
    if (!Object.keys(fields).length) {
      throw new ComplianceValidationError("No editable fields were provided.");
    }

    if (hasOwn(fields, "name")) {
      await assertUniqueTemplateName(ComplianceTemplate, fields.name, id);
    }
    if (hasOwn(fields, "ruleIds")) {
      await assertSelectableRules(fields.ruleIds);
    }

    const updated = await ComplianceTemplate.findOneAndUpdate(
      { _id: id },
      { $set: { ...fields, updatedBy: req.user.userId || null } },
      { new: true, runValidators: true }
    ).lean();

    if (!updated) return templateNotFound(res);

    const ruleMap = await loadRuleMap(updated.ruleIds || []);
    return res.status(200).json({
      success: true,
      message: "Compliance template updated.",
      data: serializeTemplate(updated, ruleMap),
    });
  } catch (error) {
    return sendError(res, error, "Update compliance template error");
  }
};

// PATCH /api/superadmin/compliance/templates/:id/status
exports.updateTemplateStatus = async (req, res) => {
  try {
    const id = toObjectId(req.params.id, "template id");
    const nextStatus = req.body?.status;
    if (!nextStatus || !TEMPLATE_STATUSES.includes(nextStatus)) {
      throw new ComplianceValidationError(
        `status must be one of: ${TEMPLATE_STATUSES.join(", ")}.`
      );
    }

    const template = await ComplianceTemplate.findById(id).lean();
    if (!template) return templateNotFound(res);

    // A deactivated rule may still be referenced by historical templates. Those
    // templates stay Inactive until the rule is reactivated or removed; a
    // template that contains an Inactive rule must never be made Active.
    if (nextStatus === "Active") {
      await assertSelectableRules(template.ruleIds || []);
    }

    const updated = await ComplianceTemplate.findOneAndUpdate(
      { _id: id },
      { $set: { status: nextStatus, updatedBy: req.user.userId || null } },
      { new: true, runValidators: true }
    ).lean();

    if (!updated) return templateNotFound(res);

    const ruleMap = await loadRuleMap(updated.ruleIds || []);
    return res.status(200).json({
      success: true,
      message: `Compliance template ${nextStatus.toLowerCase()}.`,
      data: serializeTemplate(updated, ruleMap),
    });
  } catch (error) {
    return sendError(res, error, "Update compliance template status error");
  }
};

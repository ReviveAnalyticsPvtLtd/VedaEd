const {
  ComplianceValidationError,
  hasOwn,
  normalizeString,
  validateEnum,
  toObjectId,
  escapeRegex,
} = require("../compliance/complianceValidation");
const { ComplianceConflictError } = require("../compliance/complianceErrors");
const {
  RULE_SOURCES,
  RULE_CATEGORIES,
  RENEWAL_FREQUENCIES,
  APPLICABILITY_SCOPES,
  BOARDS,
  SCHOOL_TYPES,
  FACILITIES,
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
} = require("./superAdminComplianceConstants");

const normalizeRenewalRequired = (value) => {
  if (value === true || value === "Yes" || value === "yes" || value === "true") {
    return true;
  }
  if (
    value === false ||
    value === "No" ||
    value === "no" ||
    value === "false"
  ) {
    return false;
  }
  throw new ComplianceValidationError(
    "renewalRequired must be true/false or Yes/No."
  );
};

const buildRuleFields = (body = {}, { partial = false } = {}) => {
  const fields = {};

  if (!partial || hasOwn(body, "name")) {
    fields.name = normalizeString(body.name, {
      field: "name",
      required: true,
      maxLength: 200,
    });
  }
  if (!partial || hasOwn(body, "source")) {
    fields.source = validateEnum(
      body.source,
      RULE_SOURCES,
      "source",
      "Common"
    );
  }
  if (!partial || hasOwn(body, "category")) {
    fields.category = validateEnum(
      body.category,
      RULE_CATEGORIES,
      "category",
      "Safety"
    );
  }

  if (
    !partial ||
    hasOwn(body, "renewalRequired") ||
    hasOwn(body, "renewal")
  ) {
    const raw = hasOwn(body, "renewalRequired")
      ? body.renewalRequired
      : body.renewal;
    if (raw === undefined || raw === null || raw === "") {
      fields.renewalRequired = true;
    } else {
      fields.renewalRequired = normalizeRenewalRequired(raw);
    }
  }

  if (
    !partial ||
    hasOwn(body, "renewalFrequency") ||
    hasOwn(body, "frequency")
  ) {
    const raw = hasOwn(body, "renewalFrequency")
      ? body.renewalFrequency
      : body.frequency;
    if (raw === undefined || raw === null || raw === "") {
      fields.renewalFrequency =
        fields.renewalRequired === false ? "Not Fixed" : "Annual";
    } else {
      fields.renewalFrequency = validateEnum(
        raw,
        RENEWAL_FREQUENCIES,
        "renewalFrequency",
        "Annual"
      );
    }
  } else if (partial && fields.renewalRequired === false) {
    fields.renewalFrequency = "Not Fixed";
  }

  if (!partial || hasOwn(body, "description")) {
    fields.description = normalizeString(body.description, {
      field: "description",
      maxLength: 2000,
    });
  }

  return fields;
};

const buildApplicabilityFields = (body = {}) => {
  const fields = {};

  if (hasOwn(body, "scope")) {
    fields.scope = validateEnum(
      body.scope,
      APPLICABILITY_SCOPES,
      "scope",
      "All Schools"
    );
  }
  if (hasOwn(body, "board")) {
    fields.board = validateEnum(body.board, BOARDS, "board", "All");
  }
  if (hasOwn(body, "state")) {
    const state = normalizeString(body.state, {
      field: "state",
      maxLength: 120,
    });
    fields.state = state || "All";
  }
  if (hasOwn(body, "schoolType")) {
    fields.schoolType = validateEnum(
      body.schoolType,
      SCHOOL_TYPES,
      "schoolType",
      "All"
    );
  }
  if (hasOwn(body, "facility")) {
    fields.facility = validateEnum(
      body.facility,
      FACILITIES,
      "facility",
      "None"
    );
  }

  if (!Object.keys(fields).length) {
    throw new ComplianceValidationError(
      "At least one applicability field is required."
    );
  }

  return fields;
};

const normalizeRuleIds = (value, { required = false } = {}) => {
  if (!Array.isArray(value)) {
    if (required) {
      throw new ComplianceValidationError(
        "ruleIds must contain at least one rule id."
      );
    }
    return undefined;
  }

  const ids = [];
  const seen = new Set();
  for (const raw of value) {
    const id = toObjectId(raw, "ruleIds");
    if (seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
  }

  if (required && !ids.length) {
    throw new ComplianceValidationError(
      "A template must include at least one rule."
    );
  }

  return ids;
};

const buildTemplateFields = (body = {}, { partial = false } = {}) => {
  const fields = {};

  if (!partial || hasOwn(body, "name")) {
    fields.name = normalizeString(body.name, {
      field: "name",
      required: true,
      maxLength: 200,
    });
  }
  if (!partial || hasOwn(body, "board")) {
    fields.board = validateEnum(body.board, BOARDS, "board", "All");
  }
  if (!partial || hasOwn(body, "schoolType")) {
    fields.schoolType = validateEnum(
      body.schoolType,
      SCHOOL_TYPES,
      "schoolType",
      "All"
    );
  }
  if (!partial || hasOwn(body, "ruleIds")) {
    const ruleIds = normalizeRuleIds(body.ruleIds, {
      required: !partial || hasOwn(body, "ruleIds"),
    });
    if (ruleIds !== undefined) fields.ruleIds = ruleIds;
  }

  return fields;
};

const assertUniqueRuleName = async (ComplianceRule, name, excludeId = null) => {
  const query = { name: new RegExp(`^${escapeRegex(name)}$`, "i") };
  if (excludeId) query._id = { $ne: excludeId };
  if (await ComplianceRule.exists(query)) {
    throw new ComplianceConflictError(
      "A compliance rule with this name already exists.",
      "DUPLICATE_RULE_NAME"
    );
  }
};

const assertUniqueTemplateName = async (
  ComplianceTemplate,
  name,
  excludeId = null
) => {
  const query = { name: new RegExp(`^${escapeRegex(name)}$`, "i") };
  if (excludeId) query._id = { $ne: excludeId };
  if (await ComplianceTemplate.exists(query)) {
    throw new ComplianceConflictError(
      "A compliance template with this name already exists.",
      "DUPLICATE_TEMPLATE_NAME"
    );
  }
};

const pageParams = (query = {}) => {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const limit = Math.min(
    MAX_PAGE_SIZE,
    Math.max(1, Number.parseInt(query.limit, 10) || DEFAULT_PAGE_SIZE)
  );
  return { page, limit, skip: (page - 1) * limit };
};

module.exports = {
  normalizeRenewalRequired,
  buildRuleFields,
  buildApplicabilityFields,
  normalizeRuleIds,
  buildTemplateFields,
  assertUniqueRuleName,
  assertUniqueTemplateName,
  pageParams,
};

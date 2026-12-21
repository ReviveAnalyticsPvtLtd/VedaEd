const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

/** Formats an audit timestamp for the "Updated" column (DD-MMM-YYYY). */
const formatDisplayDate = (value) => {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${day}-${MONTHS[date.getUTCMonth()]}-${date.getUTCFullYear()}`;
};

const applicabilityOf = (rule) => {
  const applicability = rule?.applicability || {};
  return {
    scope: applicability.scope || "All Schools",
    board: applicability.board || "All",
    state: applicability.state || "All",
    schoolType: applicability.schoolType || "All",
    facility: applicability.facility || "None",
  };
};

const appliesToText = (applicability) => {
  switch (applicability.scope) {
    case "All Schools":
      return "All schools";
    case "Board":
      return `${applicability.board} schools`;
    case "State":
      return applicability.state;
    case "Facility":
      return `Facility: ${applicability.facility}`;
    default:
      return applicability.scope;
  }
};

const serializeRule = (rule) => {
  const applicability = applicabilityOf(rule);
  return {
    id: String(rule._id),
    _id: rule._id,
    name: rule.name,
    source: rule.source,
    category: rule.category,
    renewalRequired: Boolean(rule.renewalRequired),
    // Prototype/UI convenience aliases. `renewalRequired` is authoritative.
    renewal: rule.renewalRequired ? "Yes" : "No",
    renewalFrequency: rule.renewalFrequency || "Not Fixed",
    frequency: rule.renewalFrequency || "Not Fixed",
    description: rule.description || "",
    status: rule.status,
    applicability,
    // Flat aliases matching the prototype's rule shape. `applicability` is the
    // authoritative nested representation.
    scope: applicability.scope,
    board: applicability.board,
    state: applicability.state,
    schoolType: applicability.schoolType,
    facility: applicability.facility,
    appliesTo: appliesToText(applicability),
    createdBy: rule.createdBy || null,
    updatedBy: rule.updatedBy || null,
    createdAt: rule.createdAt,
    updatedAt: rule.updatedAt,
  };
};

const serializeRuleSummary = (rule) => ({
  id: String(rule._id),
  _id: rule._id,
  name: rule.name,
  source: rule.source,
  category: rule.category,
  status: rule.status,
});

const serializeTemplate = (template, ruleMap = new Map()) => {
  const ruleIds = (template.ruleIds || []).map(String);
  const rules = ruleIds
    .map((id) => ruleMap.get(id))
    .filter(Boolean)
    .map(serializeRuleSummary);
  const containsInactiveRules = rules.some(
    (rule) => rule.status === "Inactive"
  );

  return {
    id: String(template._id),
    _id: template._id,
    name: template.name,
    board: template.board,
    schoolType: template.schoolType,
    ruleIds,
    ruleCount: ruleIds.length,
    rules,
    status: template.status,
    containsInactiveRules,
    isUsable: template.status === "Active" && !containsInactiveRules,
    // Convenience field used by the prototype's Updated column.
    updated: formatDisplayDate(template.updatedAt),
    createdBy: template.createdBy || null,
    updatedBy: template.updatedBy || null,
    createdAt: template.createdAt,
    updatedAt: template.updatedAt,
  };
};

const serializeApplicability = (rule) => {
  const applicability = applicabilityOf(rule);
  return {
    ruleId: String(rule._id),
    id: String(rule._id),
    name: rule.name,
    status: rule.status,
    applicability,
    // Flat aliases used by the Applicability tab.
    scope: applicability.scope,
    board: applicability.board,
    state: applicability.state,
    schoolType: applicability.schoolType,
    facility: applicability.facility,
    appliesTo: appliesToText(applicability),
    updatedAt: rule.updatedAt,
  };
};

module.exports = {
  formatDisplayDate,
  applicabilityOf,
  appliesToText,
  serializeRule,
  serializeRuleSummary,
  serializeTemplate,
  serializeApplicability,
};

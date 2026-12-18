

const REQUIREMENT_CATEGORIES = [
  "Affiliation",
  "Safety",
  "Health",
  "Transport",
  "Staff",
  "Custom",
];

const REQUIREMENT_SOURCES = ["Board", "Common", "State", "Facility", "Custom"];

const REQUIREMENT_STATUSES = [
  "Compliant",
  "Due Soon",
  "Missing",
  "Expired",
  "Not Applicable",
];

const OVERRIDE_STATUSES = ["None", "Not Applicable"];

const RENEWAL_STATUSES = [
  "Not Started",
  "In Progress",
  "Submitted",
  "Renewed",
];

const DOCUMENT_STATUSES = ["Valid", "Due Soon", "Expired"];

const INSPECTION_RESULTS = ["Pending", "Passed", "Action Required"];

const INSPECTION_ACTION_STATUSES = [
  "Not Required",
  "Open",
  "In Progress",
  "Completed",
];

const DUE_SOON_DAYS = 90;

const COMPLIANCE_PERMISSIONS = [
  { name: "view_compliance", module: "Compliance" },
  { name: "create_compliance", module: "Compliance" },
  { name: "edit_compliance", module: "Compliance" },
  { name: "delete_compliance", module: "Compliance" },
];

module.exports = {
  REQUIREMENT_CATEGORIES,
  REQUIREMENT_SOURCES,
  REQUIREMENT_STATUSES,
  OVERRIDE_STATUSES,
  RENEWAL_STATUSES,
  DOCUMENT_STATUSES,
  INSPECTION_RESULTS,
  INSPECTION_ACTION_STATUSES,
  DUE_SOON_DAYS,
  COMPLIANCE_PERMISSIONS,
};

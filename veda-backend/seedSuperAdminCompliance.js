require("dotenv").config();

const mongoose = require("mongoose");
const connectDB = require("./src/config/db");
const ComplianceRule = require("./src/modules/superadminCompliance/superAdminComplianceRuleModel");
const ComplianceTemplate = require("./src/modules/superadminCompliance/superAdminComplianceTemplateModel");

/**
 * Idempotent example data for the Super Admin Compliance framework.
 *
 * The guide's example rules and templates are inserted only when a rule or
 * template with the same name does not already exist. Existing rows are never
 * overwritten, so running this after hand-editing platform data is safe.
 *
 * This script is NOT run automatically. Execute it explicitly after reviewing
 * the target database:
 *   node seedSuperAdminCompliance.js
 */

const SEED_RULES = [
  {
    name: "Fire Safety Certificate",
    source: "Common",
    category: "Safety",
    renewalRequired: true,
    renewalFrequency: "Annual",
    description: "Valid fire safety certification.",
    status: "Active",
    applicability: {
      scope: "All Schools",
      board: "All",
      state: "All",
      schoolType: "All",
      facility: "None",
    },
  },
  {
    name: "Building Safety Certificate",
    source: "Common",
    category: "Safety",
    renewalRequired: true,
    renewalFrequency: "Annual",
    description: "Building structural safety certification.",
    status: "Active",
    applicability: {
      scope: "All Schools",
      board: "All",
      state: "All",
      schoolType: "All",
      facility: "None",
    },
  },
  {
    name: "CBSE Affiliation",
    source: "Board",
    category: "Affiliation",
    renewalRequired: true,
    renewalFrequency: "5 Years",
    description: "CBSE affiliation and renewal.",
    status: "Active",
    applicability: {
      scope: "Board",
      board: "CBSE",
      state: "All",
      schoolType: "All",
      facility: "None",
    },
  },
  {
    name: "Water & Sanitation Certificate",
    source: "State",
    category: "Health",
    renewalRequired: true,
    renewalFrequency: "Annual",
    description: "Water and sanitation compliance.",
    status: "Active",
    applicability: {
      scope: "State",
      board: "All",
      state: "Madhya Pradesh",
      schoolType: "All",
      facility: "None",
    },
  },
  {
    name: "Vehicle Fitness Certificate",
    source: "Facility",
    category: "Transport",
    renewalRequired: true,
    renewalFrequency: "Annual",
    description: "Fitness certificate for school transport vehicles.",
    status: "Active",
    applicability: {
      scope: "Facility",
      board: "All",
      state: "All",
      schoolType: "All",
      facility: "Transport",
    },
  },
  {
    name: "Teacher Qualification Record",
    source: "Common",
    category: "Staff",
    renewalRequired: false,
    renewalFrequency: "Not Fixed",
    description: "Qualification evidence for teaching staff.",
    status: "Draft",
    applicability: {
      scope: "All Schools",
      board: "All",
      state: "All",
      schoolType: "All",
      facility: "None",
    },
  },
];

const SEED_TEMPLATES = [
  {
    name: "CBSE Standard School",
    board: "CBSE",
    schoolType: "Private",
    ruleNames: [
      "Fire Safety Certificate",
      "Building Safety Certificate",
      "CBSE Affiliation",
      "Teacher Qualification Record",
    ],
    status: "Active",
  },
  {
    name: "School with Transport",
    board: "All",
    schoolType: "All",
    ruleNames: [
      "Fire Safety Certificate",
      "Building Safety Certificate",
      "Vehicle Fitness Certificate",
    ],
    status: "Active",
  },
];

async function run() {
  await connectDB();

  const summary = { rulesCreated: 0, templatesCreated: 0 };
  const ruleByName = new Map();

  for (const rule of SEED_RULES) {
    let existing = await ComplianceRule.findOne({ name: rule.name });
    if (!existing) {
      existing = await ComplianceRule.create(rule);
      summary.rulesCreated += 1;
    }
    ruleByName.set(rule.name, existing);
  }

  for (const template of SEED_TEMPLATES) {
    const existing = await ComplianceTemplate.findOne({ name: template.name });
    if (existing) continue;

    const ruleIds = template.ruleNames
      .map((name) => ruleByName.get(name)?._id)
      .filter(Boolean);

    if (!ruleIds.length) continue;

    await ComplianceTemplate.create({
      name: template.name,
      board: template.board,
      schoolType: template.schoolType,
      ruleIds,
      status: template.status,
    });
    summary.templatesCreated += 1;
  }

  console.log("Super Admin Compliance seed completed:", summary);
  await mongoose.disconnect();
}

run().catch(async (error) => {
  console.error("Super Admin Compliance seed failed:", error);
  try {
    await mongoose.disconnect();
  } catch (_) {
    // Ignore disconnect failures while reporting the original error.
  }
  process.exitCode = 1;
});

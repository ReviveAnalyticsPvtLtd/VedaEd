const mongoose = require("mongoose");
const {
  RULE_SOURCES,
  RULE_CATEGORIES,
  RULE_STATUSES,
  RENEWAL_FREQUENCIES,
  APPLICABILITY_SCOPES,
  BOARDS,
  SCHOOL_TYPES,
  FACILITIES,
} = require("./superAdminComplianceConstants");

const applicabilitySchema = new mongoose.Schema(
  {
    scope: {
      type: String,
      enum: APPLICABILITY_SCOPES,
      default: "All Schools",
    },
    board: {
      type: String,
      enum: BOARDS,
      default: "All",
    },
    state: {
      type: String,
      trim: true,
      default: "All",
      maxlength: 120,
    },
    schoolType: {
      type: String,
      enum: SCHOOL_TYPES,
      default: "All",
    },
    facility: {
      type: String,
      enum: FACILITIES,
      default: "None",
    },
  },
  { _id: false }
);

const complianceRuleSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    source: {
      type: String,
      enum: RULE_SOURCES,
      required: true,
      default: "Common",
    },
    category: {
      type: String,
      enum: RULE_CATEGORIES,
      required: true,
      default: "Safety",
    },
    renewalRequired: {
      type: Boolean,
      default: true,
    },
    renewalFrequency: {
      type: String,
      enum: RENEWAL_FREQUENCIES,
      default: "Annual",
    },
    description: {
      type: String,
      trim: true,
      default: "",
      maxlength: 2000,
    },
    status: {
      type: String,
      enum: RULE_STATUSES,
      default: "Draft",
      index: true,
    },
    applicability: {
      type: applicabilitySchema,
      default: () => ({}),
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  { timestamps: true }
);

complianceRuleSchema.index({ name: 1 });
complianceRuleSchema.index({ source: 1, category: 1 });
complianceRuleSchema.index({ "applicability.scope": 1 });
complianceRuleSchema.index({ "applicability.board": 1 });
complianceRuleSchema.index({ "applicability.state": 1 });
complianceRuleSchema.index({ "applicability.facility": 1 });

module.exports = mongoose.model("ComplianceRule", complianceRuleSchema);

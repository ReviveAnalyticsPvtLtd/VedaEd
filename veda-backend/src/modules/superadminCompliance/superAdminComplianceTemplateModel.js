const mongoose = require("mongoose");
const {
  BOARDS,
  SCHOOL_TYPES,
  TEMPLATE_STATUSES,
} = require("./superAdminComplianceConstants");

const complianceTemplateSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    board: {
      type: String,
      enum: BOARDS,
      default: "All",
    },
    schoolType: {
      type: String,
      enum: SCHOOL_TYPES,
      default: "All",
    },
    ruleIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: "ComplianceRule" }],
      default: [],
    },
    status: {
      type: String,
      enum: TEMPLATE_STATUSES,
      default: "Active",
      index: true,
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

complianceTemplateSchema.index({ name: 1 });
complianceTemplateSchema.index({ board: 1, schoolType: 1 });
complianceTemplateSchema.index({ ruleIds: 1 });

module.exports = mongoose.model(
  "ComplianceTemplate",
  complianceTemplateSchema
);

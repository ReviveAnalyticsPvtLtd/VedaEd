const mongoose = require("mongoose");
const {
  REQUIREMENT_CATEGORIES,
  REQUIREMENT_SOURCES,
  OVERRIDE_STATUSES,
  RENEWAL_STATUSES,
} = require("./complianceConstants");

const complianceRequirementSchema = new mongoose.Schema(
  {
    schoolId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "School",
      required: true,
      index: true,
      immutable: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    category: {
      type: String,
      enum: REQUIREMENT_CATEGORIES,
      default: "Custom",
    },
    source: {
      type: String,
      enum: REQUIREMENT_SOURCES,
      default: "Custom",
    },
    owner: {
      type: String,
      trim: true,
      default: "",
      maxlength: 120,
    },
    certificateNumber: {
      type: String,
      trim: true,
      default: "",
      maxlength: 120,
    },
    issuingAuthority: {
      type: String,
      trim: true,
      default: "",
      maxlength: 160,
    },
    issueDate: {
      type: Date,
      default: null,
    },
    expiryDate: {
      type: Date,
      default: null,
    },

    overrideStatus: {
      type: String,
      enum: OVERRIDE_STATUSES,
      default: "None",
    },
    overrideReason: {
      type: String,
      trim: true,
      default: "",
      maxlength: 1000,
    },
    overrideBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    overrideAt: {
      type: Date,
      default: null,
    },
    renewalStatus: {
      type: String,
      enum: RENEWAL_STATUSES,
      default: "Not Started",
    },
    remarks: {
      type: String,
      trim: true,
      default: "",
      maxlength: 2000,
    },

    isArchived: {
      type: Boolean,
      default: false,
      index: true,
    },
    archivedAt: {
      type: Date,
      default: null,
    },
    archivedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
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

complianceRequirementSchema.index({
  schoolId: 1,
  isArchived: 1,
  category: 1,
});
complianceRequirementSchema.index({
  schoolId: 1,
  isArchived: 1,
  expiryDate: 1,
});
complianceRequirementSchema.index({ schoolId: 1, name: 1 });

module.exports = mongoose.model(
  "ComplianceRequirement",
  complianceRequirementSchema
);

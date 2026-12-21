const mongoose = require("mongoose");
const { RENEWAL_STATUSES } = require("./complianceConstants");

const complianceRenewalSchema = new mongoose.Schema(
  {
    schoolId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "School",
      required: true,
      index: true,
      immutable: true,
    },
    requirementId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "ComplianceRequirement",
      required: true,
      index: true,
    },
    previousExpiryDate: {
      type: Date,
      default: null,
    },
    newExpiryDate: {
      type: Date,
      default: null,
    },
    status: {
      type: String,
      enum: RENEWAL_STATUSES,
      required: true,
    },
    notes: {
      type: String,
      trim: true,
      default: "",
      maxlength: 2000,
    },

    documentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "ComplianceDocument",
      default: null,
    },
    performedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    deletedAt: {
      type: Date,
      default: null,
    },
    deletedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  { timestamps: true }
);

complianceRenewalSchema.index({
  schoolId: 1,
  requirementId: 1,
  createdAt: -1,
});
complianceRenewalSchema.index({ schoolId: 1, status: 1 });
complianceRenewalSchema.index({ schoolId: 1, requirementId: 1, deletedAt: 1 });

module.exports = mongoose.model(
  "ComplianceRenewal",
  complianceRenewalSchema
);

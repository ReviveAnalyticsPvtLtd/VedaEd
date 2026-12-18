const mongoose = require("mongoose");

const complianceDocumentSchema = new mongoose.Schema(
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
    originalName: {
      type: String,
      required: true,
      trim: true,
    },

    storedName: {
      type: String,
      required: true,
      trim: true,
    },
    mimeType: {
      type: String,
      trim: true,
      default: "",
    },
    sizeBytes: {
      type: Number,
      default: 0,
    },
    issueDate: {
      type: Date,
      default: null,
    },
    expiryDate: {
      type: Date,
      default: null,
    },
    notes: {
      type: String,
      trim: true,
      default: "",
      maxlength: 2000,
    },
    isCurrent: {
      type: Boolean,
      default: false,
    },
    uploadedBy: {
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

complianceDocumentSchema.index({
  schoolId: 1,
  requirementId: 1,
  isCurrent: 1,
});
complianceDocumentSchema.index({ schoolId: 1, deletedAt: 1 });

complianceDocumentSchema.index(
  { requirementId: 1 },
  {
    unique: true,
    partialFilterExpression: { isCurrent: true, deletedAt: null },
    name: "one_live_current_document_per_requirement",
  }
);

module.exports = mongoose.model(
  "ComplianceDocument",
  complianceDocumentSchema
);

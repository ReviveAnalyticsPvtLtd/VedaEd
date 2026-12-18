const mongoose = require("mongoose");
const {
  INSPECTION_RESULTS,
  INSPECTION_ACTION_STATUSES,
} = require("./complianceConstants");

const complianceInspectionSchema = new mongoose.Schema(
  {
    schoolId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "School",
      required: true,
      index: true,
      immutable: true,
    },
    inspectionDate: {
      type: Date,
      required: true,
    },
    type: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    authority: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    result: {
      type: String,
      enum: INSPECTION_RESULTS,
      default: "Pending",
    },
    findings: {
      type: String,
      trim: true,
      default: "",
      maxlength: 4000,
    },
    correctiveAction: {
      type: String,
      trim: true,
      default: "",
      maxlength: 4000,
    },
    dueDate: {
      type: Date,
      default: null,
    },
    actionStatus: {
      type: String,
      enum: INSPECTION_ACTION_STATUSES,
      default: "Not Required",
    },
    requirementId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "ComplianceRequirement",
      default: null,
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

complianceInspectionSchema.index({ schoolId: 1, inspectionDate: -1 });
complianceInspectionSchema.index({ schoolId: 1, result: 1 });
complianceInspectionSchema.index({
  schoolId: 1,
  deletedAt: 1,
  inspectionDate: -1,
});

module.exports = mongoose.model(
  "ComplianceInspection",
  complianceInspectionSchema
);

const { formatDateOnly } = require("./complianceValidation");
const { computeDocumentStatus } = require("./complianceStatusService");

const serializeRequirement = (doc, statusInfo) => ({
  id: String(doc._id),
  _id: doc._id,
  schoolId: doc.schoolId,
  name: doc.name,
  category: doc.category,
  source: doc.source,
  owner: doc.owner || "",
  certificateNumber: doc.certificateNumber || "",
  issuingAuthority: doc.issuingAuthority || "",
  issueDate: formatDateOnly(doc.issueDate),
  expiryDate: formatDateOnly(doc.expiryDate),
  overrideStatus: doc.overrideStatus || "None",
  overrideReason: doc.overrideReason || "",
  overrideBy: doc.overrideBy || null,
  overrideAt: doc.overrideAt || null,
  renewalStatus: doc.renewalStatus || "Not Started",
  remarks: doc.remarks || "",
  isArchived: Boolean(doc.isArchived),
  archivedAt: doc.archivedAt || null,
  status: statusInfo.status,
  daysUntilExpiry: statusInfo.daysUntilExpiry,
  hasCurrentDocument: Boolean(statusInfo.hasCurrentDocument),
  createdAt: doc.createdAt,
  updatedAt: doc.updatedAt,
});

const serializeRenewal = (doc) => ({
  id: String(doc._id),
  _id: doc._id,
  schoolId: doc.schoolId,
  requirementId: doc.requirementId,
  previousExpiryDate: formatDateOnly(doc.previousExpiryDate),
  newExpiryDate: formatDateOnly(doc.newExpiryDate),
  status: doc.status,
  notes: doc.notes || "",
  documentId: doc.documentId || null,
  performedBy: doc.performedBy || null,
  createdAt: doc.createdAt,
  updatedAt: doc.updatedAt,
  deletedAt: doc.deletedAt || null,
  deletedBy: doc.deletedBy || null,
});

const serializeInspection = (doc) => ({
  id: String(doc._id),
  _id: doc._id,
  schoolId: doc.schoolId,
  inspectionDate: formatDateOnly(doc.inspectionDate),
  type: doc.type,
  authority: doc.authority,
  result: doc.result || "Pending",
  findings: doc.findings || "",
  correctiveAction: doc.correctiveAction || "",
  dueDate: formatDateOnly(doc.dueDate),
  actionStatus: doc.actionStatus || "Not Required",
  requirementId: doc.requirementId || null,
  createdBy: doc.createdBy || null,
  updatedBy: doc.updatedBy || null,
  createdAt: doc.createdAt,
  updatedAt: doc.updatedAt,
  deletedAt: doc.deletedAt || null,
  deletedBy: doc.deletedBy || null,
});

const serializeDocument = (doc, now = new Date()) => {
  const statusInfo = computeDocumentStatus({
    expiryDate: doc.expiryDate,
    now,
  });
  return {
    id: String(doc._id),
    _id: doc._id,
    requirementId: doc.requirementId,
    originalName: doc.originalName,
    mimeType: doc.mimeType || "",
    sizeBytes: doc.sizeBytes || 0,
    issueDate: formatDateOnly(doc.issueDate),
    expiryDate: formatDateOnly(doc.expiryDate),
    notes: doc.notes || "",
    isCurrent: Boolean(doc.isCurrent),
    status: statusInfo.status,
    daysUntilExpiry: statusInfo.daysUntilExpiry,
    uploadedAt: doc.createdAt,
    uploadedBy: doc.uploadedBy || null,
    deletedAt: doc.deletedAt || null,
  };
};

module.exports = {
  serializeRequirement,
  serializeRenewal,
  serializeInspection,
  serializeDocument,
};

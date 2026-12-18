const mongoose = require("mongoose");

const ComplianceRequirement = require("./complianceRequirementModel");
const ComplianceDocument = require("./complianceDocumentModel");
const {
  REQUIREMENT_CATEGORIES,
  REQUIREMENT_SOURCES,
  REQUIREMENT_STATUSES,
  RENEWAL_STATUSES,
  DUE_SOON_DAYS,
} = require("./complianceConstants");
const {
  ComplianceValidationError,
  hasOwn,
  parseDateOnly,
  normalizeString,
  validateEnum,
  toObjectId,
  escapeRegex,
} = require("./complianceValidation");
const { computeRequirementStatus } = require("./complianceStatusService");
const { resolveSchoolId } = require("./complianceTenant");
const {
  serializeRequirement,
  serializeDocument,
} = require("./complianceSerializers");
const { sendError } = require("./complianceErrors");

const SORTABLE_FIELDS = new Set([
  "createdAt",
  "updatedAt",
  "name",
  "expiryDate",
]);

const buildRequirementFields = (body, { partial = false } = {}) => {
  const fields = {};

  if (!partial || hasOwn(body, "name")) {
    fields.name = normalizeString(body.name, {
      field: "name",
      required: true,
      maxLength: 200,
    });
  }
  if (!partial || hasOwn(body, "category")) {
    fields.category = validateEnum(
      body.category,
      REQUIREMENT_CATEGORIES,
      "category",
      "Custom"
    );
  }
  if (!partial || hasOwn(body, "source")) {
    fields.source = validateEnum(
      body.source,
      REQUIREMENT_SOURCES,
      "source",
      "Custom"
    );
  }
  if (!partial || hasOwn(body, "owner")) {
    fields.owner = normalizeString(body.owner, {
      field: "owner",
      maxLength: 120,
    });
  }
  if (!partial || hasOwn(body, "certificateNumber")) {
    fields.certificateNumber = normalizeString(body.certificateNumber, {
      field: "certificateNumber",
      maxLength: 120,
    });
  }
  if (!partial || hasOwn(body, "issuingAuthority")) {
    fields.issuingAuthority = normalizeString(body.issuingAuthority, {
      field: "issuingAuthority",
      maxLength: 160,
    });
  }
  if (!partial || hasOwn(body, "issueDate")) {
    fields.issueDate = parseDateOnly(body.issueDate, "issueDate");
  }
  if (!partial || hasOwn(body, "expiryDate")) {
    fields.expiryDate = parseDateOnly(body.expiryDate, "expiryDate");
  }
  if (!partial || hasOwn(body, "remarks")) {
    fields.remarks = normalizeString(body.remarks, {
      field: "remarks",
      maxLength: 2000,
    });
  }

  return fields;
};

const assertDateOrder = (issueDate, expiryDate) => {
  if (issueDate && expiryDate && issueDate.getTime() > expiryDate.getTime()) {
    throw new ComplianceValidationError(
      "issueDate cannot be later than expiryDate."
    );
  }
};

const currentDocumentCountMap = async (schoolId, requirementIds) => {
  if (!requirementIds.length) return new Map();
  const rows = await ComplianceDocument.aggregate([
    {
      $match: {
        schoolId: new mongoose.Types.ObjectId(String(schoolId)),
        requirementId: { $in: requirementIds },
        isCurrent: true,
        deletedAt: null,
      },
    },
    { $group: { _id: "$requirementId", count: { $sum: 1 } } },
  ]);
  return new Map(rows.map((row) => [String(row._id), row.count]));
};

const statusForRequirement = (requirement, documentCount, now = new Date()) =>
  computeRequirementStatus({
    overrideStatus: requirement.overrideStatus,
    hasCurrentDocument: documentCount > 0,
    expiryDate: requirement.expiryDate,
    now,
  });

// GET /api/compliance/requirements
exports.listRequirements = async (req, res) => {
  const schoolId = resolveSchoolId(req, res);
  if (!schoolId) return;

  try {
    const {
      search = "",
      status = "All",
      category = "All",
      source = "All",
      includeArchived = "false",
      page = "1",
      limit = "50",
      sort = "createdAt",
      order = "desc",
    } = req.query;

    if (status !== "All" && !REQUIREMENT_STATUSES.includes(status)) {
      throw new ComplianceValidationError(
        `status must be one of: All, ${REQUIREMENT_STATUSES.join(", ")}.`
      );
    }
    if (category !== "All" && !REQUIREMENT_CATEGORIES.includes(category)) {
      throw new ComplianceValidationError(
        `category must be one of: All, ${REQUIREMENT_CATEGORIES.join(", ")}.`
      );
    }
    if (source !== "All" && !REQUIREMENT_SOURCES.includes(source)) {
      throw new ComplianceValidationError(
        `source must be one of: All, ${REQUIREMENT_SOURCES.join(", ")}.`
      );
    }

    const pageNumber = Math.max(1, Number.parseInt(page, 10) || 1);
    const pageSize = Math.min(
      200,
      Math.max(1, Number.parseInt(limit, 10) || 50)
    );
    const sortField = SORTABLE_FIELDS.has(sort) ? sort : "createdAt";
    const sortOrder = String(order).toLowerCase() === "asc" ? 1 : -1;

    const query = { schoolId };
    if (String(includeArchived).toLowerCase() !== "true") {
      query.isArchived = false;
    }
    if (category !== "All") query.category = category;
    if (source !== "All") query.source = source;
    if (String(search).trim()) {
      const pattern = new RegExp(escapeRegex(String(search).trim()), "i");
      query.$or = [
        { name: pattern },
        { certificateNumber: pattern },
        { issuingAuthority: pattern },
        { owner: pattern },
      ];
    }

    // Status is computed from evidence, so it cannot be a plain Mongo filter.
    // Load the school's matching requirements, compute, filter, then paginate.
    const requirements = await ComplianceRequirement.find(query)
      .sort({ [sortField]: sortOrder })
      .lean();

    const documentCounts = await currentDocumentCountMap(
      schoolId,
      requirements.map((requirement) => requirement._id)
    );

    const now = new Date();
    let items = requirements.map((requirement) => {
      const count = documentCounts.get(String(requirement._id)) || 0;
      return serializeRequirement(
        requirement,
        statusForRequirement(requirement, count, now)
      );
    });

    if (status !== "All") {
      items = items.filter((item) => item.status === status);
    }

    const total = items.length;
    const start = (pageNumber - 1) * pageSize;
    const paged = items.slice(start, start + pageSize);

    return res.status(200).json({
      success: true,
      data: paged,
      meta: {
        total,
        page: pageNumber,
        limit: pageSize,
        totalPages: Math.ceil(total / pageSize) || 0,
      },
    });
  } catch (error) {
    return sendError(res, error, "List compliance requirements error");
  }
};

// GET /api/compliance/requirements/:id
exports.getRequirement = async (req, res) => {
  const schoolId = resolveSchoolId(req, res);
  if (!schoolId) return;

  try {
    const id = toObjectId(req.params.id, "requirement id");
    const requirement = await ComplianceRequirement.findOne({
      _id: id,
      schoolId,
    }).lean();
    if (!requirement) {
      return res.status(404).json({
        success: false,
        code: "NOT_FOUND",
        message: "Compliance requirement not found.",
      });
    }

    const documents = await ComplianceDocument.find({
      schoolId,
      requirementId: requirement._id,
      deletedAt: null,
    })
      .sort({ createdAt: -1 })
      .lean();

    const currentCount = documents.filter((doc) => doc.isCurrent).length;
    const now = new Date();

    return res.status(200).json({
      success: true,
      data: {
        ...serializeRequirement(
          requirement,
          statusForRequirement(requirement, currentCount, now)
        ),
        documents: documents.map((doc) => serializeDocument(doc, now)),
      },
    });
  } catch (error) {
    return sendError(res, error, "Get compliance requirement error");
  }
};

// POST /api/compliance/requirements
exports.createRequirement = async (req, res) => {
  const schoolId = resolveSchoolId(req, res);
  if (!schoolId) return;

  try {
    const fields = buildRequirementFields(req.body || {});
    assertDateOrder(fields.issueDate, fields.expiryDate);

    const requirement = await ComplianceRequirement.create({
      ...fields,
      // Server-derived tenant. Any client-supplied schoolId is ignored.
      schoolId,
      createdBy: req.user.userId || null,
      updatedBy: req.user.userId || null,
    });

    const now = new Date();
    return res.status(201).json({
      success: true,
      data: serializeRequirement(
        requirement.toObject(),
        statusForRequirement(requirement, 0, now)
      ),
    });
  } catch (error) {
    return sendError(res, error, "Create compliance requirement error");
  }
};

// PUT /api/compliance/requirements/:id
exports.updateRequirement = async (req, res) => {
  const schoolId = resolveSchoolId(req, res);
  if (!schoolId) return;

  try {
    const id = toObjectId(req.params.id, "requirement id");
    const existing = await ComplianceRequirement.findOne({
      _id: id,
      schoolId,
    }).lean();
    if (!existing) {
      return res.status(404).json({
        success: false,
        code: "NOT_FOUND",
        message: "Compliance requirement not found.",
      });
    }
    if (existing.isArchived) {
      return res.status(409).json({
        success: false,
        code: "REQUIREMENT_ARCHIVED",
        message: "Archived requirements cannot be edited.",
      });
    }

    const fields = buildRequirementFields(req.body || {}, { partial: true });
    if (!Object.keys(fields).length) {
      throw new ComplianceValidationError("No editable fields were provided.");
    }

    const issueDate = hasOwn(fields, "issueDate")
      ? fields.issueDate
      : existing.issueDate;
    const expiryDate = hasOwn(fields, "expiryDate")
      ? fields.expiryDate
      : existing.expiryDate;
    assertDateOrder(issueDate, expiryDate);

    const updated = await ComplianceRequirement.findOneAndUpdate(
      { _id: id, schoolId, isArchived: false },
      { $set: { ...fields, updatedBy: req.user.userId || null } },
      { new: true, runValidators: true }
    ).lean();
    if (!updated) {
      return res.status(404).json({
        success: false,
        code: "NOT_FOUND",
        message: "Compliance requirement not found.",
      });
    }

    const counts = await currentDocumentCountMap(schoolId, [updated._id]);
    const now = new Date();
    return res.status(200).json({
      success: true,
      data: serializeRequirement(
        updated,
        statusForRequirement(updated, counts.get(String(updated._id)) || 0, now)
      ),
    });
  } catch (error) {
    return sendError(res, error, "Update compliance requirement error");
  }
};

// DELETE /api/compliance/requirements/:id (soft archive)
exports.archiveRequirement = async (req, res) => {
  const schoolId = resolveSchoolId(req, res);
  if (!schoolId) return;

  try {
    const id = toObjectId(req.params.id, "requirement id");
    const archived = await ComplianceRequirement.findOneAndUpdate(
      { _id: id, schoolId, isArchived: false },
      {
        $set: {
          isArchived: true,
          archivedAt: new Date(),
          archivedBy: req.user.userId || null,
          updatedBy: req.user.userId || null,
        },
      },
      { new: true }
    ).lean();

    if (!archived) {
      return res.status(404).json({
        success: false,
        code: "NOT_FOUND",
        message: "Compliance requirement not found or already archived.",
      });
    }

    // Documents and renewal history are deliberately left untouched for audit.
    const counts = await currentDocumentCountMap(schoolId, [archived._id]);
    const now = new Date();
    return res.status(200).json({
      success: true,
      message: "Compliance requirement archived.",
      data: serializeRequirement(
        archived,
        statusForRequirement(
          archived,
          counts.get(String(archived._id)) || 0,
          now
        )
      ),
    });
  } catch (error) {
    return sendError(res, error, "Archive compliance requirement error");
  }
};

// PATCH /api/compliance/requirements/:id/override
exports.setNotApplicableOverride = async (req, res) => {
  const schoolId = resolveSchoolId(req, res);
  if (!schoolId) return;

  try {
    // Defense in depth: only the Admin role may set or clear this override,
    // even if another role is later granted edit_compliance.
    if (String(req.user.role || "").toLowerCase() !== "admin") {
      return res.status(403).json({
        success: false,
        code: "ADMIN_ONLY",
        message: "Only an Admin can change the Not Applicable override.",
      });
    }

    const id = toObjectId(req.params.id, "requirement id");
    const existing = await ComplianceRequirement.findOne({
      _id: id,
      schoolId,
    }).lean();
    if (!existing) {
      return res.status(404).json({
        success: false,
        code: "NOT_FOUND",
        message: "Compliance requirement not found.",
      });
    }
    if (existing.isArchived) {
      return res.status(409).json({
        success: false,
        code: "REQUIREMENT_ARCHIVED",
        message: "Archived requirements cannot be changed.",
      });
    }

    let setting;
    if (hasOwn(req.body || {}, "notApplicable")) {
      setting = Boolean(req.body.notApplicable);
    } else if (hasOwn(req.body || {}, "overrideStatus")) {
      const value = req.body.overrideStatus;
      if (value === "Not Applicable") setting = true;
      else if (value === "None") setting = false;
      else {
        throw new ComplianceValidationError(
          "overrideStatus must be 'Not Applicable' or 'None'."
        );
      }
    } else {
      throw new ComplianceValidationError(
        "notApplicable (boolean) is required."
      );
    }

    const update = setting
      ? {
          overrideStatus: "Not Applicable",
          overrideReason: normalizeString(req.body.reason, {
            field: "reason",
            required: true,
            maxLength: 1000,
          }),
          overrideBy: req.user.userId || null,
          overrideAt: new Date(),
          updatedBy: req.user.userId || null,
        }
      : {
          overrideStatus: "None",
          overrideReason: "",
          overrideBy: null,
          overrideAt: null,
          updatedBy: req.user.userId || null,
        };

    const updated = await ComplianceRequirement.findOneAndUpdate(
      { _id: id, schoolId, isArchived: false },
      { $set: update },
      { new: true, runValidators: true }
    ).lean();
    if (!updated) {
      return res.status(404).json({
        success: false,
        code: "NOT_FOUND",
        message: "Compliance requirement not found.",
      });
    }

    const counts = await currentDocumentCountMap(schoolId, [updated._id]);
    const now = new Date();
    return res.status(200).json({
      success: true,
      data: serializeRequirement(
        updated,
        statusForRequirement(updated, counts.get(String(updated._id)) || 0, now)
      ),
    });
  } catch (error) {
    return sendError(res, error, "Set compliance override error");
  }
};

// GET /api/compliance/meta
exports.getComplianceMeta = async (req, res) => {
  return res.status(200).json({
    success: true,
    data: {
      categories: REQUIREMENT_CATEGORIES,
      sources: REQUIREMENT_SOURCES,
      requirementStatuses: REQUIREMENT_STATUSES,
      renewalStatuses: RENEWAL_STATUSES,
      dueSoonDays: DUE_SOON_DAYS,
    },
  });
};

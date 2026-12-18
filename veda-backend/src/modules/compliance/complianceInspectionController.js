const ComplianceInspection = require("./complianceInspectionModel");
const {
  INSPECTION_RESULTS,
  INSPECTION_ACTION_STATUSES,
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
const {
  resolveSchoolId,
  findSchoolRequirement,
} = require("./complianceTenant");
const { serializeInspection } = require("./complianceSerializers");
const { sendError } = require("./complianceErrors");

const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 200;

const buildInspectionFields = (body, { partial = false } = {}) => {
  const fields = {};

  if (!partial || hasOwn(body, "inspectionDate")) {
    const inspectionDate = parseDateOnly(
      body.inspectionDate,
      "inspectionDate"
    );
    if (!inspectionDate) {
      throw new ComplianceValidationError("inspectionDate is required.");
    }
    fields.inspectionDate = inspectionDate;
  }
  if (!partial || hasOwn(body, "type")) {
    fields.type = normalizeString(body.type, {
      field: "type",
      required: true,
      maxLength: 200,
    });
  }
  if (!partial || hasOwn(body, "authority")) {
    fields.authority = normalizeString(body.authority, {
      field: "authority",
      required: true,
      maxLength: 200,
    });
  }
  if (!partial || hasOwn(body, "result")) {
    fields.result = validateEnum(
      body.result,
      INSPECTION_RESULTS,
      "result",
      "Pending"
    );
  }
  if (!partial || hasOwn(body, "findings")) {
    fields.findings = normalizeString(body.findings, {
      field: "findings",
      maxLength: 4000,
    });
  }
  if (!partial || hasOwn(body, "correctiveAction")) {
    fields.correctiveAction = normalizeString(body.correctiveAction, {
      field: "correctiveAction",
      maxLength: 4000,
    });
  }
  if (!partial || hasOwn(body, "dueDate")) {
    fields.dueDate = parseDateOnly(body.dueDate, "dueDate");
  }
  if (!partial || hasOwn(body, "actionStatus")) {
    fields.actionStatus = validateEnum(
      body.actionStatus,
      INSPECTION_ACTION_STATUSES,
      "actionStatus",
      "Not Required"
    );
  }
  if (!partial || hasOwn(body, "requirementId")) {
    const raw = body.requirementId;
    fields.requirementId =
      raw === undefined || raw === null || raw === ""
        ? null
        : toObjectId(raw, "requirementId");
  }

  return fields;
};

const inspectionNotFound = (res) =>
  res.status(404).json({
    success: false,
    code: "NOT_FOUND",
    message: "Compliance inspection not found.",
  });

const requirementNotFound = (res) =>
  res.status(404).json({
    success: false,
    code: "NOT_FOUND",
    message: "Compliance requirement not found.",
  });

const pageParams = (query) => {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const limit = Math.min(
    MAX_PAGE_SIZE,
    Math.max(1, Number.parseInt(query.limit, 10) || DEFAULT_PAGE_SIZE)
  );
  return { page, limit, skip: (page - 1) * limit };
};

const requirementLinkExists = async ({ schoolId, requirementId }) => {
  if (!requirementId) return true;
  const requirement = await findSchoolRequirement({
    requirementId,
    schoolId,
  });
  return Boolean(requirement);
};

// GET /api/compliance/inspections
exports.listInspections = async (req, res) => {
  const schoolId = resolveSchoolId(req, res);
  if (!schoolId) return;

  try {
    const {
      requirementId,
      result = "All",
      actionStatus = "All",
      search = "",
      includeDeleted = "false",
    } = req.query || {};

    if (result !== "All" && !INSPECTION_RESULTS.includes(result)) {
      throw new ComplianceValidationError(
        `result must be one of: All, ${INSPECTION_RESULTS.join(", ")}.`
      );
    }
    if (
      actionStatus !== "All" &&
      !INSPECTION_ACTION_STATUSES.includes(actionStatus)
    ) {
      throw new ComplianceValidationError(
        `actionStatus must be one of: All, ${INSPECTION_ACTION_STATUSES.join(
          ", "
        )}.`
      );
    }

    const query = { schoolId };

    if (requirementId) {
      const validRequirementId = toObjectId(requirementId, "requirementId");
      const requirement = await findSchoolRequirement({
        requirementId: validRequirementId,
        schoolId,
      });
      if (!requirement) return requirementNotFound(res);
      query.requirementId = validRequirementId;
    }

    if (String(includeDeleted).toLowerCase() !== "true") {
      query.deletedAt = null;
    }
    if (result !== "All") query.result = result;
    if (actionStatus !== "All") query.actionStatus = actionStatus;

    if (String(search).trim()) {
      const pattern = new RegExp(escapeRegex(String(search).trim()), "i");
      query.$or = [
        { type: pattern },
        { authority: pattern },
        { findings: pattern },
        { correctiveAction: pattern },
      ];
    }

    const { page, limit, skip } = pageParams(req.query || {});
    const total = await ComplianceInspection.countDocuments(query);
    const inspections = await ComplianceInspection.find(query)
      .sort({ inspectionDate: -1, createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean();

    return res.status(200).json({
      success: true,
      data: inspections.map(serializeInspection),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 0,
      },
    });
  } catch (error) {
    return sendError(res, error, "List compliance inspections error");
  }
};

// GET /api/compliance/inspections/:id
exports.getInspection = async (req, res) => {
  const schoolId = resolveSchoolId(req, res);
  if (!schoolId) return;

  try {
    const id = toObjectId(req.params.id, "inspection id");
    const query = { _id: id, schoolId };
    if (String(req.query?.includeDeleted).toLowerCase() !== "true") {
      query.deletedAt = null;
    }

    const inspection = await ComplianceInspection.findOne(query).lean();
    if (!inspection) return inspectionNotFound(res);

    return res.status(200).json({
      success: true,
      data: serializeInspection(inspection),
    });
  } catch (error) {
    return sendError(res, error, "Get compliance inspection error");
  }
};

// POST /api/compliance/inspections
exports.createInspection = async (req, res) => {
  const schoolId = resolveSchoolId(req, res);
  if (!schoolId) return;

  try {
    const fields = buildInspectionFields(req.body || {});

    if (fields.requirementId) {
      const exists = await requirementLinkExists({
        schoolId,
        requirementId: fields.requirementId,
      });
      if (!exists) return requirementNotFound(res);
    }

    const inspection = await ComplianceInspection.create({
      ...fields,
      // Server-derived tenant. Any client-supplied schoolId is ignored.
      schoolId,
      createdBy: req.user.userId || null,
      updatedBy: req.user.userId || null,
    });

    return res.status(201).json({
      success: true,
      data: serializeInspection(inspection.toObject()),
    });
  } catch (error) {
    return sendError(res, error, "Create compliance inspection error");
  }
};

// PUT /api/compliance/inspections/:id
exports.updateInspection = async (req, res) => {
  const schoolId = resolveSchoolId(req, res);
  if (!schoolId) return;

  try {
    const id = toObjectId(req.params.id, "inspection id");
    const existing = await ComplianceInspection.findOne({
      _id: id,
      schoolId,
      deletedAt: null,
    }).lean();
    if (!existing) return inspectionNotFound(res);

    const fields = buildInspectionFields(req.body || {}, { partial: true });
    if (!Object.keys(fields).length) {
      throw new ComplianceValidationError(
        "No editable fields were provided."
      );
    }

    if (fields.requirementId) {
      const exists = await requirementLinkExists({
        schoolId,
        requirementId: fields.requirementId,
      });
      if (!exists) return requirementNotFound(res);
    }

    const updated = await ComplianceInspection.findOneAndUpdate(
      { _id: id, schoolId, deletedAt: null },
      {
        $set: {
          ...fields,
          updatedBy: req.user.userId || null,
        },
      },
      { new: true, runValidators: true }
    ).lean();

    if (!updated) return inspectionNotFound(res);

    return res.status(200).json({
      success: true,
      data: serializeInspection(updated),
    });
  } catch (error) {
    return sendError(res, error, "Update compliance inspection error");
  }
};

// DELETE /api/compliance/inspections/:id (soft delete)
exports.deleteInspection = async (req, res) => {
  const schoolId = resolveSchoolId(req, res);
  if (!schoolId) return;

  try {
    const id = toObjectId(req.params.id, "inspection id");
    const deleted = await ComplianceInspection.findOneAndUpdate(
      { _id: id, schoolId, deletedAt: null },
      {
        $set: {
          deletedAt: new Date(),
          deletedBy: req.user.userId || null,
        },
      },
      { new: true, runValidators: true }
    ).lean();

    if (!deleted) return inspectionNotFound(res);

    return res.status(200).json({
      success: true,
      message: "Compliance inspection deleted.",
      data: serializeInspection(deleted),
    });
  } catch (error) {
    return sendError(res, error, "Delete compliance inspection error");
  }
};

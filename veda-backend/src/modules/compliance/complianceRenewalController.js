const ComplianceRequirement = require("./complianceRequirementModel");
const ComplianceRenewal = require("./complianceRenewalModel");
const ComplianceDocument = require("./complianceDocumentModel");
const { RENEWAL_STATUSES } = require("./complianceConstants");
const {
  ComplianceValidationError,
  hasOwn,
  parseDateOnly,
  normalizeString,
  validateEnum,
  toObjectId,
} = require("./complianceValidation");
const {
  resolveSchoolId,
  findSchoolRequirement,
} = require("./complianceTenant");
const { serializeRenewal } = require("./complianceSerializers");
const { ComplianceConflictError, sendError } = require("./complianceErrors");

const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 200;

const buildRenewalFields = (body, { partial = false } = {}) => {
  const fields = {};

  if (!partial || hasOwn(body, "status")) {
    fields.status = validateEnum(
      body.status,
      RENEWAL_STATUSES,
      "status",
      "Not Started"
    );
  }
  if (!partial || hasOwn(body, "newExpiryDate")) {
    fields.newExpiryDate = parseDateOnly(
      body.newExpiryDate,
      "newExpiryDate"
    );
  }
  if (!partial || hasOwn(body, "notes")) {
    fields.notes = normalizeString(body.notes, {
      field: "notes",
      maxLength: 2000,
    });
  }
  if (!partial || hasOwn(body, "documentId")) {
    const raw = body.documentId;
    fields.documentId =
      raw === undefined || raw === null || raw === ""
        ? null
        : toObjectId(raw, "documentId");
  }

  return fields;
};

const sameDate = (left, right) => {
  if (!left && !right) return true;
  if (!left || !right) return false;
  return new Date(left).getTime() === new Date(right).getTime();
};

const assertRenewedExpiry = (status, newExpiryDate) => {
  if (status === "Renewed" && !newExpiryDate) {
    throw new ComplianceValidationError(
      "newExpiryDate is required when status is Renewed."
    );
  }
};

const assertRequirementModifiable = (requirement) => {
  if (requirement?.isArchived) {
    throw new ComplianceConflictError(
      "Archived requirements cannot be changed.",
      "REQUIREMENT_ARCHIVED"
    );
  }
};

const requirementNotFound = (res) =>
  res.status(404).json({
    success: false,
    code: "NOT_FOUND",
    message: "Compliance requirement not found.",
  });

const renewalNotFound = (res) =>
  res.status(404).json({
    success: false,
    code: "NOT_FOUND",
    message: "Compliance renewal not found.",
  });

const pageParams = (query) => {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const limit = Math.min(
    MAX_PAGE_SIZE,
    Math.max(1, Number.parseInt(query.limit, 10) || DEFAULT_PAGE_SIZE)
  );
  return { page, limit, skip: (page - 1) * limit };
};

const findLatestRenewal = async ({ schoolId, requirementId }) =>
  ComplianceRenewal.findOne({
    schoolId,
    requirementId,
    deletedAt: null,
  })
    .sort({ createdAt: -1, _id: -1 })
    .lean();

const assertSupportingDocument = async ({
  schoolId,
  requirementId,
  documentId,
}) => {
  const document = await ComplianceDocument.findOne({
    _id: documentId,
    schoolId,
    requirementId,
    deletedAt: null,
  })
    .select("_id")
    .lean();

  if (!document) {
    throw new ComplianceValidationError(
      "documentId must reference a non-deleted document for this requirement.",
      "INVALID_SUPPORTING_DOCUMENT"
    );
  }

  return document._id;
};

const applyRequirementRenewal = async ({
  schoolId,
  requirementId,
  status,
  newExpiryDate,
  userId,
}) => {
  const set = {
    renewalStatus: status,
    updatedBy: userId || null,
  };
  if (status === "Renewed") {
    set.expiryDate = newExpiryDate || null;
  }

  const updated = await ComplianceRequirement.findOneAndUpdate(
    { _id: requirementId, schoolId, isArchived: false },
    { $set: set },
    { new: true, runValidators: true }
  ).lean();

  if (!updated) {
    throw new ComplianceConflictError(
      "Archived requirements cannot be changed.",
      "REQUIREMENT_ARCHIVED"
    );
  }

  return updated;
};

// GET /api/compliance/renewals
exports.listRenewals = async (req, res) => {
  const schoolId = resolveSchoolId(req, res);
  if (!schoolId) return;

  try {
    const {
      requirementId,
      status = "All",
      includeDeleted = "false",
    } = req.query || {};

    if (status !== "All" && !RENEWAL_STATUSES.includes(status)) {
      throw new ComplianceValidationError(
        `status must be one of: All, ${RENEWAL_STATUSES.join(", ")}.`
      );
    }

    const query = { schoolId };

    if (requirementId) {
      const validRequirementId = toObjectId(
        requirementId,
        "requirementId"
      );
      // Validate ownership before exposing anything linked to the requirement.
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
    if (status !== "All") query.status = status;

    const { page, limit, skip } = pageParams(req.query || {});
    const total = await ComplianceRenewal.countDocuments(query);
    const renewals = await ComplianceRenewal.find(query)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .lean();

    return res.status(200).json({
      success: true,
      data: renewals.map(serializeRenewal),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 0,
      },
    });
  } catch (error) {
    return sendError(res, error, "List compliance renewals error");
  }
};

// GET /api/compliance/requirements/:id/renewals
exports.listRequirementRenewals = async (req, res) => {
  const schoolId = resolveSchoolId(req, res);
  if (!schoolId) return;

  try {
    const requirementId = toObjectId(req.params.id, "requirement id");
    // Archived requirements are still readable so their audit trail stays
    // available even though they can no longer be mutated.
    const requirement = await findSchoolRequirement({
      requirementId,
      schoolId,
    });
    if (!requirement) return requirementNotFound(res);

    const query = { schoolId, requirementId };
    if (String(req.query?.includeDeleted).toLowerCase() !== "true") {
      query.deletedAt = null;
    }

    const renewals = await ComplianceRenewal.find(query)
      .sort({ createdAt: -1, _id: -1 })
      .lean();

    return res.status(200).json({
      success: true,
      data: renewals.map(serializeRenewal),
      meta: {
        total: renewals.length,
        requirementId,
      },
    });
  } catch (error) {
    return sendError(res, error, "List requirement renewals error");
  }
};

// GET /api/compliance/renewals/:id
exports.getRenewal = async (req, res) => {
  const schoolId = resolveSchoolId(req, res);
  if (!schoolId) return;

  try {
    const id = toObjectId(req.params.id, "renewal id");
    const query = { _id: id, schoolId };
    if (String(req.query?.includeDeleted).toLowerCase() !== "true") {
      query.deletedAt = null;
    }

    const renewal = await ComplianceRenewal.findOne(query).lean();
    if (!renewal) return renewalNotFound(res);

    return res.status(200).json({
      success: true,
      data: serializeRenewal(renewal),
    });
  } catch (error) {
    return sendError(res, error, "Get compliance renewal error");
  }
};

// POST /api/compliance/requirements/:id/renewals
exports.createRenewal = async (req, res) => {
  const schoolId = resolveSchoolId(req, res);
  if (!schoolId) return;

  try {
    const requirementId = toObjectId(req.params.id, "requirement id");
    const body = req.body || {};

    if (hasOwn(body, "requirementId")) {
      const bodyRequirementId = toObjectId(
        body.requirementId,
        "requirementId"
      );
      if (bodyRequirementId !== requirementId) {
        throw new ComplianceValidationError(
          "requirementId does not match the requirement in the URL."
        );
      }
    }

    const requirement = await findSchoolRequirement({
      requirementId,
      schoolId,
    });
    if (!requirement) return requirementNotFound(res);
    assertRequirementModifiable(requirement);

    const fields = buildRenewalFields(body);
    assertRenewedExpiry(fields.status, fields.newExpiryDate);

    if (fields.documentId) {
      await assertSupportingDocument({
        schoolId,
        requirementId,
        documentId: fields.documentId,
      });
    }

    // Only one open cycle per requirement. A duplicate create request cannot
    // silently fork the audit trail; completed cycles are followed by a new row.
    const latest = await findLatestRenewal({ schoolId, requirementId });
    if (latest && latest.status !== "Renewed") {
      throw new ComplianceConflictError(
        "A renewal is already in progress for this requirement.",
        "RENEWAL_IN_PROGRESS"
      );
    }

    let created = null;
    try {
      created = await ComplianceRenewal.create({
        schoolId,
        requirementId,
        // Server-derived: the requirement is the source of truth for the
        // expiry that is being renewed. Any client value is ignored.
        previousExpiryDate: requirement.expiryDate || null,
        newExpiryDate: fields.newExpiryDate ?? null,
        status: fields.status,
        notes: fields.notes ?? "",
        documentId: fields.documentId ?? null,
        performedBy: req.user.userId || null,
      });

      await applyRequirementRenewal({
        schoolId,
        requirementId,
        status: created.status,
        newExpiryDate: created.newExpiryDate,
        userId: req.user.userId,
      });

      return res.status(201).json({
        success: true,
        data: serializeRenewal(created),
      });
    } catch (error) {
      // The renewal row was written before the requirement update. Remove it so
      // a failed request never leaves orphaned or half-applied history.
      if (created?._id) {
        await ComplianceRenewal.deleteOne({
          _id: created._id,
          schoolId,
        }).catch((cleanupError) => {
          console.error("Compliance renewal rollback failed:", cleanupError);
        });
      }
      return sendError(res, error, "Create compliance renewal error");
    }
  } catch (error) {
    return sendError(res, error, "Create compliance renewal error");
  }
};

// PUT /api/compliance/renewals/:id
exports.updateRenewal = async (req, res) => {
  const schoolId = resolveSchoolId(req, res);
  if (!schoolId) return;

  try {
    const id = toObjectId(req.params.id, "renewal id");
    const body = req.body || {};

    const existing = await ComplianceRenewal.findOne({
      _id: id,
      schoolId,
      deletedAt: null,
    }).lean();
    if (!existing) return renewalNotFound(res);

    const requirement = await findSchoolRequirement({
      requirementId: existing.requirementId,
      schoolId,
    });
    if (!requirement) return requirementNotFound(res);
    assertRequirementModifiable(requirement);

    if (hasOwn(body, "requirementId")) {
      const bodyRequirementId = toObjectId(
        body.requirementId,
        "requirementId"
      );
      if (bodyRequirementId !== String(existing.requirementId)) {
        throw new ComplianceValidationError(
          "requirementId cannot be changed for an existing renewal."
        );
      }
    }

    const fields = buildRenewalFields(body, { partial: true });
    if (!Object.keys(fields).length) {
      throw new ComplianceValidationError(
        "No editable fields were provided."
      );
    }

    const nextStatus = hasOwn(fields, "status")
      ? fields.status
      : existing.status;
    const nextNewExpiry = hasOwn(fields, "newExpiryDate")
      ? fields.newExpiryDate
      : existing.newExpiryDate;
    assertRenewedExpiry(nextStatus, nextNewExpiry);

    // Only the current cycle may be edited. Earlier rows are audit history.
    const latest = await findLatestRenewal({
      schoolId,
      requirementId: existing.requirementId,
    });
    if (!latest || String(latest._id) !== String(existing._id)) {
      throw new ComplianceConflictError(
        "Only the current renewal cycle can be updated.",
        "RENEWAL_HISTORY_READ_ONLY"
      );
    }

    // A completed renewal is history. Notes and supporting evidence may still
    // be attached, but the status and expiry that define the history cannot be
    // rewritten. Repeating the same Renewed payload is idempotent.
    if (existing.status === "Renewed") {
      if (nextStatus !== "Renewed") {
        throw new ComplianceConflictError(
          "A completed renewal cannot be reopened.",
          "RENEWAL_FINALIZED"
        );
      }
      if (
        hasOwn(fields, "newExpiryDate") &&
        !sameDate(fields.newExpiryDate, existing.newExpiryDate)
      ) {
        throw new ComplianceConflictError(
          "A completed renewal's expiry date cannot be changed.",
          "RENEWAL_FINALIZED"
        );
      }
    }

    if (fields.documentId) {
      await assertSupportingDocument({
        schoolId,
        requirementId: existing.requirementId,
        documentId: fields.documentId,
      });
    }

    let updated = null;
    try {
      updated = await ComplianceRenewal.findOneAndUpdate(
        { _id: id, schoolId, deletedAt: null },
        {
          $set: {
            ...fields,
            // The authenticated actor performed this workflow step.
            performedBy: req.user.userId || null,
          },
        },
        { new: true, runValidators: true }
      ).lean();

      if (!updated) return renewalNotFound(res);

      await applyRequirementRenewal({
        schoolId,
        requirementId: existing.requirementId,
        status: updated.status,
        newExpiryDate: updated.newExpiryDate,
        userId: req.user.userId,
      });
    } catch (error) {
      // Compensate only if the renewal row was actually written. The
      // requirement update is a single atomic write, so it either applied or
      // did not; restoring the row keeps the two collections consistent.
      if (updated?._id) {
        await ComplianceRenewal.updateOne(
          { _id: id, schoolId },
          {
            $set: {
              status: existing.status,
              newExpiryDate: existing.newExpiryDate,
              notes: existing.notes || "",
              documentId: existing.documentId || null,
              performedBy: existing.performedBy || null,
            },
          }
        ).catch((cleanupError) => {
          console.error(
            "Compliance renewal update rollback failed:",
            cleanupError
          );
        });
      }
      return sendError(res, error, "Update compliance renewal error");
    }

    return res.status(200).json({
      success: true,
      data: serializeRenewal(updated),
    });
  } catch (error) {
    return sendError(res, error, "Update compliance renewal error");
  }
};

// DELETE /api/compliance/renewals/:id (soft delete the current open cycle)
exports.deleteRenewal = async (req, res) => {
  const schoolId = resolveSchoolId(req, res);
  if (!schoolId) return;

  try {
    const id = toObjectId(req.params.id, "renewal id");
    const existing = await ComplianceRenewal.findOne({
      _id: id,
      schoolId,
      deletedAt: null,
    }).lean();
    if (!existing) return renewalNotFound(res);

    const requirement = await findSchoolRequirement({
      requirementId: existing.requirementId,
      schoolId,
    });
    if (!requirement) return requirementNotFound(res);
    assertRequirementModifiable(requirement);

    const latest = await findLatestRenewal({
      schoolId,
      requirementId: existing.requirementId,
    });
    if (!latest || String(latest._id) !== String(existing._id)) {
      throw new ComplianceConflictError(
        "Only the current renewal cycle can be deleted.",
        "RENEWAL_HISTORY_READ_ONLY"
      );
    }

    if (existing.status === "Renewed") {
      throw new ComplianceConflictError(
        "A completed renewal is audit history and cannot be deleted.",
        "RENEWAL_FINALIZED"
      );
    }

    const deleted = await ComplianceRenewal.findOneAndUpdate(
      { _id: id, schoolId, deletedAt: null },
      {
        $set: {
          deletedAt: new Date(),
          deletedBy: req.user.userId || null,
        },
      },
      { new: true, runValidators: true }
    ).lean();

    if (!deleted) return renewalNotFound(res);

    try {
      // The open cycle was removed, so the requirement falls back to the most
      // recent surviving cycle (normally a completed Renewed row), or resets to
      // Not Started when this was the only cycle. Its expiry is not rolled back:
      // deleting an open, non-Renewed cycle never changed that expiry.
      const nextLatest = await findLatestRenewal({
        schoolId,
        requirementId: existing.requirementId,
      });
      const result = await ComplianceRequirement.updateOne(
        { _id: existing.requirementId, schoolId, isArchived: false },
        {
          $set: {
            renewalStatus: nextLatest?.status || "Not Started",
            updatedBy: req.user.userId || null,
          },
        }
      );
      if (!result.matchedCount) {
        throw new ComplianceConflictError(
          "Archived requirements cannot be changed.",
          "REQUIREMENT_ARCHIVED"
        );
      }
    } catch (error) {
      // Restore the row rather than leave a deleted renewal with a requirement
      // that still points at it.
      await ComplianceRenewal.updateOne(
        { _id: id, schoolId },
        { $set: { deletedAt: null, deletedBy: null } }
      ).catch((cleanupError) => {
        console.error("Compliance renewal delete rollback failed:", cleanupError);
      });
      return sendError(res, error, "Delete compliance renewal error");
    }

    return res.status(200).json({
      success: true,
      message: "Compliance renewal deleted.",
      data: serializeRenewal(deleted),
    });
  } catch (error) {
    return sendError(res, error, "Delete compliance renewal error");
  }
};

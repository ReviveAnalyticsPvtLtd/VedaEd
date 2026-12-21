const fs = require("fs");

const ComplianceRequirement = require("./complianceRequirementModel");
const ComplianceDocument = require("./complianceDocumentModel");
const {
  ComplianceValidationError,
  hasOwn,
  parseDateOnly,
  normalizeString,
  toObjectId,
} = require("./complianceValidation");
const { resolveSchoolId } = require("./complianceTenant");
const { serializeDocument } = require("./complianceSerializers");
const { ComplianceConflictError, sendError } = require("./complianceErrors");
const {
  sanitizeOriginalName,
  removeStoredFile,
  storedFileExists,
} = require("./complianceUpload");

const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 200;

const parseBoolean = (value, field) => {
  if (value === undefined || value === "" || value === null) return undefined;
  if (typeof value === "boolean") return value;
  if (value === true || value === "true" || value === "1" || value === 1) {
    return true;
  }
  if (value === false || value === "false" || value === "0" || value === 0) {
    return false;
  }
  throw new ComplianceValidationError(`${field} must be a boolean.`);
};

const readRequestedCurrent = (body) =>
  hasOwn(body, "isCurrent")
    ? parseBoolean(body.isCurrent, "isCurrent")
    : undefined;

const assertDateOrder = (issueDate, expiryDate) => {
  if (issueDate && expiryDate && issueDate.getTime() > expiryDate.getTime()) {
    throw new ComplianceValidationError(
      "issueDate cannot be later than expiryDate."
    );
  }
};

const buildDocumentFields = (body, { partial = false } = {}) => {
  const fields = {};
  if (!partial || hasOwn(body, "issueDate")) {
    fields.issueDate = parseDateOnly(body.issueDate, "issueDate");
  }
  if (!partial || hasOwn(body, "expiryDate")) {
    fields.expiryDate = parseDateOnly(body.expiryDate, "expiryDate");
  }
  if (!partial || hasOwn(body, "notes")) {
    fields.notes = normalizeString(body.notes, {
      field: "notes",
      maxLength: 2000,
    });
  }
  return fields;
};

const cleanupUploadedFile = async (file) => {
  if (!file?.filename) return;
  try {
    await removeStoredFile(file.filename);
  } catch (error) {
    console.error("Compliance upload cleanup failed:", error);
  }
};

const findDocumentRequirement = async ({ schoolId, requirementId }) =>
  ComplianceRequirement.findOne({ _id: requirementId, schoolId })
    .select("isArchived")
    .lean();

const assertRequirementModifiable = (requirement) => {
  if (requirement?.isArchived) {
    throw new ComplianceConflictError(
      "Archived requirements cannot be changed.",
      "REQUIREMENT_ARCHIVED"
    );
  }
};

// Keeps the requirement's effective expiry equal to the current evidence.
// Called only when a current, non-deleted document exists.
const syncRequirementExpiry = async ({
  schoolId,
  requirementId,
  expiryDate,
  userId,
}) => {
  await ComplianceRequirement.updateOne(
    { _id: requirementId, schoolId },
    {
      $set: {
        expiryDate: expiryDate || null,
        updatedBy: userId || null,
      },
    }
  );
};

const demoteCurrentDocuments = async ({
  schoolId,
  requirementId,
  excludeId = null,
}) => {
  const query = {
    schoolId,
    requirementId,
    isCurrent: true,
    deletedAt: null,
  };
  if (excludeId) query._id = { $ne: excludeId };

  const rows = await ComplianceDocument.find(query).select("_id").lean();
  const ids = rows.map((row) => row._id);
  if (ids.length) {
    await ComplianceDocument.updateMany(
      { _id: { $in: ids }, schoolId },
      { $set: { isCurrent: false } }
    );
  }
  return ids;
};

const rollbackDocumentWrite = async ({
  schoolId,
  createdId = null,
  storedName = null,
  restoreIds = [],
}) => {
  if (createdId) {
    try {
      await ComplianceDocument.deleteOne({ _id: createdId, schoolId });
    } catch (error) {
      console.error("Compliance rollback delete failed:", error);
    }
  }

  for (const id of restoreIds) {
    try {
      await ComplianceDocument.updateOne(
        { _id: id, schoolId, deletedAt: null },
        { $set: { isCurrent: true } }
      );
    } catch (error) {
      // A restore can legitimately race another current row; only a duplicate
      // key means another row already won, which is safe to ignore.
      if (error?.code !== 11000) {
        console.error("Compliance rollback restore failed:", error);
      }
    }
  }

  if (storedName) {
    try {
      await removeStoredFile(storedName);
    } catch (error) {
      console.error("Compliance rollback file cleanup failed:", error);
    }
  }
};

const documentNotFound = (res) =>
  res.status(404).json({
    success: false,
    code: "NOT_FOUND",
    message: "Compliance document not found.",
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
    Math.max(
      1,
      Number.parseInt(query.limit, 10) || DEFAULT_PAGE_SIZE
    )
  );
  return { page, limit, skip: (page - 1) * limit };
};

// GET /api/compliance/documents
exports.listDocuments = async (req, res) => {
  const schoolId = resolveSchoolId(req, res);
  if (!schoolId) return;

  try {
    const {
      requirementId,
      currentOnly = "false",
      includeDeleted = "false",
    } = req.query || {};

    const query = { schoolId };

    if (requirementId) {
      const validRequirementId = toObjectId(requirementId, "requirementId");
      // Validate requirement ownership before exposing any linked documents,
      // even when the result would otherwise be empty.
      const requirement = await ComplianceRequirement.findOne({
        _id: validRequirementId,
        schoolId,
      })
        .select("_id")
        .lean();
      if (!requirement) return requirementNotFound(res);
      query.requirementId = validRequirementId;
    }

    const includeDeletedFlag =
      String(includeDeleted).toLowerCase() === "true";
    const currentOnlyFlag = String(currentOnly).toLowerCase() === "true";

    if (!includeDeletedFlag) query.deletedAt = null;
    if (currentOnlyFlag) {
      query.isCurrent = true;
      // Current evidence is always non-deleted.
      query.deletedAt = null;
    }

    const { page, limit, skip } = pageParams(req.query || {});
    const total = await ComplianceDocument.countDocuments(query);
    const documents = await ComplianceDocument.find(query)
      .sort({ isCurrent: -1, createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean();

    const now = new Date();
    return res.status(200).json({
      success: true,
      data: documents.map((doc) => serializeDocument(doc, now)),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 0,
      },
    });
  } catch (error) {
    return sendError(res, error, "List compliance documents error");
  }
};

// GET /api/compliance/documents/:id
exports.getDocument = async (req, res) => {
  const schoolId = resolveSchoolId(req, res);
  if (!schoolId) return;

  try {
    const id = toObjectId(req.params.id, "document id");
    const document = await ComplianceDocument.findOne({
      _id: id,
      schoolId,
      deletedAt: null,
    }).lean();

    if (!document) return documentNotFound(res);

    return res.status(200).json({
      success: true,
      data: serializeDocument(document),
    });
  } catch (error) {
    return sendError(res, error, "Get compliance document error");
  }
};

// POST /api/compliance/documents
exports.createDocument = async (req, res) => {
  const schoolId = resolveSchoolId(req, res);
  if (!schoolId) {
    await cleanupUploadedFile(req.file);
    return;
  }

  try {
    if (!req.file) {
      throw new ComplianceValidationError("A document file is required.");
    }

    const body = req.body || {};
    const requirementId = toObjectId(body.requirementId, "requirementId");
    const requirement = await findDocumentRequirement({
      schoolId,
      requirementId,
    });
    if (!requirement) {
      await cleanupUploadedFile(req.file);
      return requirementNotFound(res);
    }
    assertRequirementModifiable(requirement);

    const fields = buildDocumentFields(body);
    assertDateOrder(fields.issueDate, fields.expiryDate);
    const requestedCurrent = readRequestedCurrent(body);
    const wantCurrent =
      requestedCurrent === undefined ? true : requestedCurrent;

    let createdId = null;
    let demotedIds = [];
    let promoted = false;

    try {
      const created = await ComplianceDocument.create({
        schoolId,
        requirementId,
        originalName: sanitizeOriginalName(req.file.originalname),
        storedName: req.file.filename,
        mimeType: req.file.mimetype || "",
        sizeBytes: Number(req.file.size) || 0,
        issueDate: fields.issueDate ?? null,
        expiryDate: fields.expiryDate ?? null,
        notes: fields.notes ?? "",
        isCurrent: false,
        uploadedBy: req.user.userId || null,
      });
      createdId = created._id;

      let finalDocument = created;

      if (wantCurrent) {
        demotedIds = await demoteCurrentDocuments({
          schoolId,
          requirementId,
        });
        finalDocument = await ComplianceDocument.findOneAndUpdate(
          { _id: createdId, schoolId },
          { $set: { isCurrent: true } },
          { new: true, runValidators: true }
        );
        if (!finalDocument) {
          throw new Error("Failed to mark the document as current.");
        }
        promoted = true;
        await syncRequirementExpiry({
          schoolId,
          requirementId: finalDocument.requirementId,
          expiryDate: finalDocument.expiryDate,
          userId: req.user.userId,
        });
      }

      return res.status(201).json({
        success: true,
        data: serializeDocument(finalDocument),
      });
    } catch (error) {
      if (promoted && createdId) {
        await ComplianceDocument.updateOne(
          { _id: createdId, schoolId },
          { $set: { isCurrent: false } }
        ).catch(() => {});
      }
      await rollbackDocumentWrite({
        schoolId,
        createdId,
        storedName: req.file.filename,
        restoreIds: demotedIds,
      });
      return sendError(res, error, "Create compliance document error");
    }
  } catch (error) {
    await cleanupUploadedFile(req.file);
    return sendError(res, error, "Create compliance document error");
  }
};

// PUT /api/compliance/documents/:id
exports.updateDocument = async (req, res) => {
  const schoolId = resolveSchoolId(req, res);
  if (!schoolId) {
    await cleanupUploadedFile(req.file);
    return;
  }

  try {
    const id = toObjectId(req.params.id, "document id");
    const existing = await ComplianceDocument.findOne({
      _id: id,
      schoolId,
      deletedAt: null,
    }).lean();
    if (!existing) {
      await cleanupUploadedFile(req.file);
      return documentNotFound(res);
    }

    const requirement = await findDocumentRequirement({
      schoolId,
      requirementId: existing.requirementId,
    });
    if (!requirement) {
      await cleanupUploadedFile(req.file);
      return requirementNotFound(res);
    }
    assertRequirementModifiable(requirement);

    const body = req.body || {};
    if (hasOwn(body, "requirementId")) {
      const bodyRequirementId = toObjectId(
        body.requirementId,
        "requirementId"
      );
      if (bodyRequirementId !== String(existing.requirementId)) {
        throw new ComplianceValidationError(
          "requirementId cannot be changed for an existing document."
        );
      }
    }

    const fields = buildDocumentFields(body, { partial: true });
    const requestedCurrent = readRequestedCurrent(body);

    if (
      !req.file &&
      !Object.keys(fields).length &&
      requestedCurrent === undefined
    ) {
      throw new ComplianceValidationError(
        "No editable fields were provided."
      );
    }

    const nextIssueDate = hasOwn(fields, "issueDate")
      ? fields.issueDate
      : existing.issueDate;
    const nextExpiryDate = hasOwn(fields, "expiryDate")
      ? fields.expiryDate
      : existing.expiryDate;
    assertDateOrder(nextIssueDate, nextExpiryDate);

    if (!req.file) {
      return updateDocumentMetadata({
        req,
        res,
        schoolId,
        existing,
        fields,
        requestedCurrent,
      });
    }

    return replaceDocumentFile({
      req,
      res,
      schoolId,
      existing,
      fields,
      requestedCurrent,
      nextIssueDate,
      nextExpiryDate,
    });
  } catch (error) {
    await cleanupUploadedFile(req.file);
    return sendError(res, error, "Update compliance document error");
  }
};

const updateDocumentMetadata = async ({
  req,
  res,
  schoolId,
  existing,
  fields,
  requestedCurrent,
}) => {
  const wasCurrent = Boolean(existing.isCurrent);
  const previousExpiry = existing.expiryDate;
  let demotedIds = [];
  let promoted = false;

  try {
    if (requestedCurrent === true && !wasCurrent) {
      demotedIds = await demoteCurrentDocuments({
        schoolId,
        requirementId: existing.requirementId,
        excludeId: existing._id,
      });
      promoted = true;
    }

    const update = { ...fields };
    if (requestedCurrent !== undefined) update.isCurrent = requestedCurrent;

    const updated = await ComplianceDocument.findOneAndUpdate(
      { _id: existing._id, schoolId, deletedAt: null },
      { $set: update },
      { new: true, runValidators: true }
    ).lean();

    if (!updated) {
      await rollbackDocumentWrite({ schoolId, restoreIds: demotedIds });
      return documentNotFound(res);
    }

    if (updated.isCurrent) {
      try {
        await syncRequirementExpiry({
          schoolId,
          requirementId: updated.requirementId,
          expiryDate: updated.expiryDate,
          userId: req.user.userId,
        });
      } catch (syncError) {
        // If this document was already current, revert the expiry we just
        // changed so the document and requirement stay consistent.
        if (wasCurrent && hasOwn(fields, "expiryDate")) {
          await ComplianceDocument.updateOne(
            { _id: existing._id, schoolId },
            { $set: { expiryDate: previousExpiry } }
          ).catch(() => {});
        }
        throw syncError;
      }
    }

    return res.status(200).json({
      success: true,
      data: serializeDocument(updated),
    });
  } catch (error) {
    if (promoted) {
      await ComplianceDocument.updateOne(
        { _id: existing._id, schoolId },
        { $set: { isCurrent: false } }
      ).catch(() => {});
    }
    await rollbackDocumentWrite({ schoolId, restoreIds: demotedIds });
    return sendError(res, error, "Update compliance document error");
  }
};

const replaceDocumentFile = async ({
  req,
  res,
  schoolId,
  existing,
  fields,
  requestedCurrent,
  nextIssueDate,
  nextExpiryDate,
}) => {
  const storedName = req.file.filename;
  let createdId = null;
  let demotedIds = [];
  let promoted = false;

  try {
    const created = await ComplianceDocument.create({
      schoolId,
      requirementId: existing.requirementId,
      originalName: sanitizeOriginalName(req.file.originalname),
      storedName,
      mimeType: req.file.mimetype || "",
      sizeBytes: Number(req.file.size) || 0,
      issueDate: nextIssueDate ?? null,
      expiryDate: nextExpiryDate ?? null,
      notes: hasOwn(fields, "notes")
        ? fields.notes
        : existing.notes || "",
      isCurrent: false,
      uploadedBy: req.user.userId || null,
    });
    createdId = created._id;

    // A replacement inherits the replaced document's current status unless the
    // caller explicitly asks otherwise.
    const targetCurrent =
      requestedCurrent === undefined
        ? Boolean(existing.isCurrent)
        : requestedCurrent;

    let finalDocument = created;

    if (targetCurrent) {
      demotedIds = await demoteCurrentDocuments({
        schoolId,
        requirementId: existing.requirementId,
      });
      finalDocument = await ComplianceDocument.findOneAndUpdate(
        { _id: createdId, schoolId },
        { $set: { isCurrent: true } },
        { new: true, runValidators: true }
      );
      if (!finalDocument) {
        throw new Error("Failed to mark the replacement document as current.");
      }
      promoted = true;
      await syncRequirementExpiry({
        schoolId,
        requirementId: finalDocument.requirementId,
        expiryDate: finalDocument.expiryDate,
        userId: req.user.userId,
      });
    } else if (existing.isCurrent) {
      // The old current file is demoted to history and the replacement is
      // explicitly non-current, so no current evidence remains.
      demotedIds = [existing._id];
      await ComplianceDocument.updateOne(
        { _id: existing._id, schoolId, deletedAt: null },
        { $set: { isCurrent: false } }
      );
    }

    return res.status(200).json({
      success: true,
      data: serializeDocument(finalDocument),
    });
  } catch (error) {
    if (promoted && createdId) {
      await ComplianceDocument.updateOne(
        { _id: createdId, schoolId },
        { $set: { isCurrent: false } }
      ).catch(() => {});
    }
    await rollbackDocumentWrite({
      schoolId,
      createdId,
      storedName,
      restoreIds: demotedIds,
    });
    return sendError(res, error, "Replace compliance document error");
  }
};

// DELETE /api/compliance/documents/:id
exports.deleteDocument = async (req, res) => {
  const schoolId = resolveSchoolId(req, res);
  if (!schoolId) return;

  try {
    const id = toObjectId(req.params.id, "document id");
    const existing = await ComplianceDocument.findOne({
      _id: id,
      schoolId,
      deletedAt: null,
    }).lean();
    if (!existing) return documentNotFound(res);

    const requirement = await findDocumentRequirement({
      schoolId,
      requirementId: existing.requirementId,
    });
    if (!requirement) return requirementNotFound(res);
    assertRequirementModifiable(requirement);

    const deleted = await ComplianceDocument.findOneAndUpdate(
      { _id: id, schoolId, deletedAt: null },
      {
        $set: {
          deletedAt: new Date(),
          deletedBy: req.user.userId || null,
          // A soft-deleted row is never current evidence, even if legacy data
          // left the flag set.
          isCurrent: false,
        },
      },
      { new: true, runValidators: true }
    ).lean();

    if (!deleted) return documentNotFound(res);

    // The stored file is intentionally retained: the row still exists for
    // audit and therefore the file is not orphaned. Requirement.expiryDate is
    // also left untouched; the requirement becomes Missing because it no
    // longer has current evidence.
    return res.status(200).json({
      success: true,
      message: "Compliance document deleted.",
      data: serializeDocument(deleted),
    });
  } catch (error) {
    return sendError(res, error, "Delete compliance document error");
  }
};

const contentDisposition = (originalName) => {
  const safeName = sanitizeOriginalName(originalName);
  const asciiName = safeName
    .replace(/[^\x20-\x7e]/g, "_")
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/[\r\n]/g, " ");
  const encodedName = encodeURIComponent(safeName).replace(
    /['()*]/g,
    (character) =>
      `%${character.charCodeAt(0).toString(16).toUpperCase()}`
  );
  return `attachment; filename="${asciiName}"; filename*=UTF-8''${encodedName}`;
};

// GET /api/compliance/documents/:id/download
exports.downloadDocument = async (req, res) => {
  const schoolId = resolveSchoolId(req, res);
  if (!schoolId) return;

  try {
    const id = toObjectId(req.params.id, "document id");
    const document = await ComplianceDocument.findOne({
      _id: id,
      schoolId,
      deletedAt: null,
    }).lean();
    if (!document) return documentNotFound(res);

    // Path-traversal safe resolution: only a plain generated filename inside
    // the private Compliance directory can ever be opened.
    const filePath = await storedFileExists(document.storedName);
    if (!filePath) {
      return res.status(404).json({
        success: false,
        code: "FILE_NOT_FOUND",
        message: "The stored document file is no longer available.",
      });
    }

    let buffer;
    try {
      buffer = await fs.promises.readFile(filePath);
    } catch (error) {
      if (error?.code === "ENOENT") {
        return res.status(404).json({
          success: false,
          code: "FILE_NOT_FOUND",
          message: "The stored document file is no longer available.",
        });
      }
      throw error;
    }

    res.setHeader(
      "Content-Type",
      document.mimeType || "application/octet-stream"
    );
    res.setHeader("Content-Length", String(buffer.length));
    res.setHeader(
      "Content-Disposition",
      contentDisposition(document.originalName)
    );
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");

    return res.status(200).send(buffer);
  } catch (error) {
    return sendError(res, error, "Download compliance document error");
  }
};

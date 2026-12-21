const mongoose = require("mongoose");

const ComplianceRequirement = require("./complianceRequirementModel");
const ComplianceDocument = require("./complianceDocumentModel");
const ComplianceInspection = require("./complianceInspectionModel");
const ComplianceRenewal = require("./complianceRenewalModel");
const { DUE_SOON_DAYS } = require("./complianceConstants");
const { computeRequirementStatus } = require("./complianceStatusService");
const { resolveSchoolId } = require("./complianceTenant");
const { formatDateOnly } = require("./complianceValidation");
const { serializeInspection } = require("./complianceSerializers");
const { sendError } = require("./complianceErrors");

const UPCOMING_RENEWALS_LIMIT = 5;
const RECENT_INSPECTIONS_LIMIT = 5;

const REQUIREMENT_FIELDS = [
  "name",
  "category",
  "owner",
  "certificateNumber",
  "expiryDate",
  "overrideStatus",
  "renewalStatus",
].join(" ");

const ACTION_PRIORITY = {
  Expired: 0,
  Missing: 1,
  "Due Soon": 2,
};

const ACTION_LABELS = {
  Missing: "Upload a current compliance document.",
  Expired: "Renew the expired certificate.",
  "Due Soon": "Renew the certificate before it expires.",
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

const loadActiveRequirements = async ({ schoolId, now }) => {
  const requirements = await ComplianceRequirement.find({
    schoolId,
    isArchived: false,
  })
    .select(REQUIREMENT_FIELDS)
    .lean();

  const documentCounts = await currentDocumentCountMap(
    schoolId,
    requirements.map((requirement) => requirement._id)
  );

  return requirements.map((requirement) => {
    const hasCurrentDocument =
      (documentCounts.get(String(requirement._id)) || 0) > 0;

    return {
      requirement,
      statusInfo: computeRequirementStatus({
        overrideStatus: requirement.overrideStatus,
        hasCurrentDocument,
        expiryDate: requirement.expiryDate,
        now,
      }),
    };
  });
};

const requirementId = (requirement) => String(requirement._id);

const formatActionNeeded = ({ requirement, statusInfo }) => ({
  id: requirementId(requirement),
  _id: requirement._id,
  requirementId: requirementId(requirement),
  name: requirement.name,
  category: requirement.category,
  owner: requirement.owner || "",
  certificateNumber: requirement.certificateNumber || "",
  expiryDate: formatDateOnly(requirement.expiryDate),
  status: statusInfo.status,
  daysUntilExpiry: statusInfo.daysUntilExpiry,
  daysRemaining: statusInfo.daysUntilExpiry,
  hasCurrentDocument: Boolean(statusInfo.hasCurrentDocument),
  renewalStatus: requirement.renewalStatus || "Not Started",
  action: ACTION_LABELS[statusInfo.status] || "",
});

const expirySortValue = (value) => {
  if (!value) return Number.POSITIVE_INFINITY;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime())
    ? Number.POSITIVE_INFINITY
    : date.getTime();
};

const compareActionNeeded = (left, right) => {
  const priority =
    (ACTION_PRIORITY[left.status] ?? 99) -
    (ACTION_PRIORITY[right.status] ?? 99);
  if (priority !== 0) return priority;

  const expiryDifference =
    expirySortValue(left.expiryDate) - expirySortValue(right.expiryDate);
  if (expiryDifference !== 0) return expiryDifference;

  return String(left.name).localeCompare(String(right.name));
};

const latestRenewalsByRequirement = async (schoolId, ids) => {
  if (!ids.length) return new Map();

  const rows = await ComplianceRenewal.aggregate([
    {
      $match: {
        schoolId: new mongoose.Types.ObjectId(String(schoolId)),
        requirementId: { $in: ids },
        deletedAt: null,
      },
    },
    { $sort: { createdAt: -1, _id: -1 } },
    {
      $group: {
        _id: "$requirementId",
        renewal: { $first: "$$ROOT" },
      },
    },
  ]);

  return new Map(rows.map((row) => [String(row._id), row.renewal]));
};

const formatCurrentRenewal = (renewal) => {
  if (!renewal) return null;
  return {
    id: String(renewal._id),
    _id: renewal._id,
    status: renewal.status,
    previousExpiryDate: formatDateOnly(renewal.previousExpiryDate),
    newExpiryDate: formatDateOnly(renewal.newExpiryDate),
    createdAt: renewal.createdAt,
    updatedAt: renewal.updatedAt,
  };
};

const formatUpcomingRenewal = ({ requirement, statusInfo }, renewal) => {
  const activeRenewalStatus =
    renewal?.status || requirement.renewalStatus || "Not Started";

  return {
    id: requirementId(requirement),
    _id: requirement._id,
    requirementId: requirementId(requirement),
    name: requirement.name,
    category: requirement.category,
    owner: requirement.owner || "",
    certificateNumber: requirement.certificateNumber || "",
    expiryDate: formatDateOnly(requirement.expiryDate),
    daysRemaining: statusInfo.daysUntilExpiry,
    daysUntilExpiry: statusInfo.daysUntilExpiry,
    renewalStatus: activeRenewalStatus,
    status: statusInfo.status,
    currentRenewal: formatCurrentRenewal(renewal),
  };
};

const linkedRequirementsById = async (schoolId, ids) => {
  if (!ids.length) return new Map();

  const requirements = await ComplianceRequirement.find({
    schoolId,
    _id: { $in: ids },
  })
    .select("name category owner isArchived")
    .lean();

  return new Map(
    requirements.map((requirement) => [String(requirement._id), requirement])
  );
};

const formatRecentInspection = (inspection, requirement) => ({
  ...serializeInspection(inspection),
  requirement: requirement
    ? {
        id: String(requirement._id),
        _id: requirement._id,
        name: requirement.name,
        category: requirement.category,
        owner: requirement.owner || "",
        isArchived: Boolean(requirement.isArchived),
      }
    : null,
  requirementName: requirement?.name || null,
});

// GET /api/compliance/overview
exports.getOverview = async (req, res) => {
  const schoolId = resolveSchoolId(req, res);
  if (!schoolId) return;

  try {
    // A single "now" keeps every section aligned even if the request crosses
    // midnight, and preserves the shared UTC day-boundary rules.
    const now = new Date();

    const activeRequirements = await loadActiveRequirements({
      schoolId,
      now,
    });

    const summary = {
      compliant: 0,
      dueSoon: 0,
      missing: 0,
      expired: 0,
    };

    const actionNeeded = [];

    for (const entry of activeRequirements) {
      const { status } = entry.statusInfo;
      if (status === "Compliant") summary.compliant += 1;
      else if (status === "Due Soon") summary.dueSoon += 1;
      else if (status === "Missing") summary.missing += 1;
      else if (status === "Expired") summary.expired += 1;
      // Not Applicable is a permitted override and is not a summary card.

      if (Object.prototype.hasOwnProperty.call(ACTION_PRIORITY, status)) {
        actionNeeded.push(formatActionNeeded(entry));
      }
    }

    actionNeeded.sort(compareActionNeeded);

    // Upcoming renewals are driven by the requirement's effective expiry. The
    // shipped frontend Overview shows the next 90 days (including already
    // expired items) and does not apply a status filter, so this projection
    // uses the same rule.
    const upcomingCandidates = activeRequirements
      .filter(({ requirement, statusInfo }) => {
        if (!requirement.expiryDate) return false;
        return (
          statusInfo.daysUntilExpiry !== null &&
          statusInfo.daysUntilExpiry <= DUE_SOON_DAYS
        );
      })
      .sort((left, right) => {
        const byDays =
          (left.statusInfo.daysUntilExpiry ?? Number.POSITIVE_INFINITY) -
          (right.statusInfo.daysUntilExpiry ?? Number.POSITIVE_INFINITY);
        if (byDays !== 0) return byDays;
        return String(left.requirement.name).localeCompare(
          String(right.requirement.name)
        );
      })
      .slice(0, UPCOMING_RENEWALS_LIMIT);

    const renewals = await latestRenewalsByRequirement(
      schoolId,
      upcomingCandidates.map(({ requirement }) => requirement._id)
    );

    const upcomingRenewals = upcomingCandidates.map((entry) =>
      formatUpcomingRenewal(
        entry,
        renewals.get(requirementId(entry.requirement))
      )
    );

    // Recent inspections are real records only. Soft-deleted rows and other
    // schools are excluded by the query; linked requirements are resolved in
    // one additional school-scoped query instead of N+1 lookups.
    const inspections = await ComplianceInspection.find({
      schoolId,
      deletedAt: null,
    })
      .sort({ inspectionDate: -1, createdAt: -1, _id: -1 })
      .limit(RECENT_INSPECTIONS_LIMIT)
      .lean();

    const linkedIds = [
      ...new Set(
        inspections
          .map((inspection) => inspection.requirementId)
          .filter(Boolean)
          .map((id) => String(id))
      ),
    ].map((id) => new mongoose.Types.ObjectId(id));

    const linkedRequirements = await linkedRequirementsById(
      schoolId,
      linkedIds
    );

    const recentInspections = inspections.map((inspection) =>
      formatRecentInspection(
        inspection,
        inspection.requirementId
          ? linkedRequirements.get(String(inspection.requirementId))
          : null
      )
    );

    return res.status(200).json({
      success: true,
      data: {
        summary,
        actionNeeded,
        upcomingRenewals,
        recentInspections,
      },
    });
  } catch (error) {
    return sendError(res, error, "Compliance overview error");
  }
};

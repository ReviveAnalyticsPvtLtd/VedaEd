const service = require("./vendorService");
const {
  parsePagination,
  parseDateRange,
  parseOptionalObjectId,
  parseEnum,
  parseSortDir,
} = require("./vendorValidation");

const handle = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (err) {
    const status = err.statusCode || 500;
    if (status >= 500) console.error("[vendor-api]", err);
    res.status(status).json({
      success: false,
      message: status >= 500 ? "Failed to load vendor data" : err.message,
    });
  }
};

const getOverview = handle(async (req, res) => {
  const { from, to } = parseDateRange(req.query, { defaultDays: 30 });
  const rawGrain = String(req.query.grain || "week").toLowerCase();
  const grainAlias = { daily: "day", weekly: "week", monthly: "month", day: "day", week: "week", month: "month" };
  const grain = grainAlias[rawGrain];
  if (!grain) {
    return res.status(400).json({ success: false, message: "grain is invalid" });
  }
  const schoolId = parseOptionalObjectId(req.query.schoolId, "schoolId");
  const data = await service.getOverview({ from, to, grain, schoolId });
  res.json({ success: true, data });
});

const listSchools = handle(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const q = req.query.q ? String(req.query.q).trim().slice(0, 100) : "";
  const status = parseEnum(req.query.status, ["Active", "Inactive", "Created"], "status");
  const onboardingStatus = parseEnum(
    req.query.onboarding,
    ["Completed", "In progress", "Not started", "Incomplete", "Unavailable"],
    "onboarding"
  );
  const sortBy = parseEnum(req.query.sortBy, ["registeredOn", "name", "lastActivity", "usersCount"], "sortBy") || "registeredOn";
  const sortDir = parseSortDir(req.query.sortDir);
  const data = await service.listSchools({ q, status, onboardingStatus, sortBy, sortDir, page, limit, skip });
  res.json({ success: true, data });
});

const getSchoolDetail = handle(async (req, res) => {
  const schoolId = parseOptionalObjectId(req.params.schoolId, "schoolId");
  if (!schoolId) return res.status(400).json({ success: false, message: "schoolId is required" });
  const data = await service.getSchoolDetail(schoolId);
  if (!data) return res.status(404).json({ success: false, message: "School not found" });
  res.json({ success: true, data });
});

const getUsage = handle(async (req, res) => {
  const { from, to } = parseDateRange(req.query, { defaultDays: 30 });
  const schoolId = parseOptionalObjectId(req.query.schoolId, "schoolId");
  const data = await service.getUsage({ from, to, schoolId });
  res.json({ success: true, data });
});

const getAuditLogs = handle(async (_req, res) => {
  res.json({
    success: true,
    data: {
      status: "unavailable_public",
      message: "Audit logs are not available in the public portal.",
      items: [],
      total: 0,
      page: 1,
      limit: 20,
    },
  });
});

module.exports = { getOverview, listSchools, getSchoolDetail, getUsage, getAuditLogs };

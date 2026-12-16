const mongoose = require("mongoose");
const {
  DEFAULT_PAGE,
  DEFAULT_LIMIT,
  MAX_LIMIT,
  MAX_RANGE_DAYS,
  DEFAULT_RANGE_DAYS,
} = require("./vendorConstants");

const badRequest = (message) => {
  const err = new Error(message);
  err.statusCode = 400;
  return err;
};

const parsePagination = (query = {}) => {
  const page = query.page === undefined ? DEFAULT_PAGE : Number(query.page);
  const limit = query.limit === undefined ? DEFAULT_LIMIT : Number(query.limit);
  if (!Number.isInteger(page) || page < 1) throw badRequest("page must be a positive integer");
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
    throw badRequest(`limit must be an integer between 1 and ${MAX_LIMIT}`);
  }
  return { page, limit, skip: (page - 1) * limit };
};

const parseDate = (value, name) => {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) throw badRequest(`${name} must be a valid date`);
  return d;
};

const startOfDay = (d) => {
  const x = new Date(d);
  x.setUTCHours(0, 0, 0, 0);
  return x;
};

const endOfDay = (d) => {
  const x = new Date(d);
  x.setUTCHours(23, 59, 59, 999);
  return x;
};

const parseDateRange = (query = {}, { defaultDays = DEFAULT_RANGE_DAYS } = {}) => {
  const now = new Date();
  let from = parseDate(query.from, "from");
  let to = parseDate(query.to, "to");

  if (!from && !to) {
    to = endOfDay(now);
    from = startOfDay(new Date(to.getTime() - (defaultDays - 1) * 24 * 60 * 60 * 1000));
  } else if (from && !to) {
    from = startOfDay(from);
    to = endOfDay(now);
  } else if (!from && to) {
    to = endOfDay(to);
    from = startOfDay(new Date(to.getTime() - (defaultDays - 1) * 24 * 60 * 60 * 1000));
  } else {
    from = startOfDay(from);
    to = endOfDay(to);
  }

  if (from > to) throw badRequest("from must be before or equal to to");
  const days = Math.ceil((to - from) / (24 * 60 * 60 * 1000)) + 1;
  if (days > MAX_RANGE_DAYS) throw badRequest(`date range cannot exceed ${MAX_RANGE_DAYS} days`);
  return { from, to, days };
};

const parseOptionalObjectId = (value, name = "id") => {
  if (value === undefined || value === null || value === "") return null;
  if (!mongoose.isValidObjectId(String(value))) throw badRequest(`${name} is invalid`);
  return new mongoose.Types.ObjectId(String(value));
};

const parseEnum = (value, allowed, name) => {
  if (value === undefined || value === null || value === "") return null;
  const normalized = String(value).trim();
  const match = allowed.find((v) => v.toLowerCase() === normalized.toLowerCase());
  if (!match) throw badRequest(`${name} is invalid`);
  return match;
};

const parseSortDir = (value) => {
  const v = String(value || "desc").toLowerCase();
  if (v !== "asc" && v !== "desc") throw badRequest("sortDir must be asc or desc");
  return v === "asc" ? 1 : -1;
};

const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

module.exports = {
  badRequest,
  parsePagination,
  parseDateRange,
  parseOptionalObjectId,
  parseEnum,
  parseSortDir,
  escapeRegex,
};

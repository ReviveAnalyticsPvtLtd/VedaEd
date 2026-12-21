const mongoose = require("mongoose");

class ComplianceValidationError extends Error {
  constructor(message, code = "VALIDATION_ERROR") {
    super(message);
    this.name = "ComplianceValidationError";
    this.code = code;
    this.status = 400;
  }
}

const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

const hasOwn = (object, key) =>
  Object.prototype.hasOwnProperty.call(object || {}, key);

const parseDateOnly = (value, fieldName = "date") => {
  if (value === undefined || value === null || value === "") return null;

  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) {
      throw new ComplianceValidationError(`${fieldName} is not a valid date.`);
    }
    return new Date(
      Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate())
    );
  }

  if (typeof value !== "string") {
    throw new ComplianceValidationError(
      `${fieldName} must be a YYYY-MM-DD date string.`
    );
  }

  const match = DATE_ONLY_PATTERN.exec(value.trim());
  if (!match) {
    throw new ComplianceValidationError(
      `${fieldName} must be a YYYY-MM-DD date string.`
    );
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(Date.UTC(year, month - 1, day));

  // Reject impossible calendar dates such as 2026-02-31.
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    throw new ComplianceValidationError(`${fieldName} is not a valid date.`);
  }

  return parsed;
};

/** Formats a stored Date as YYYY-MM-DD without timezone conversion. */
const formatDateOnly = (value) => {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const normalizeString = (
  value,
  { field = "value", required = false, maxLength = null } = {}
) => {
  if (value === undefined || value === null) {
    if (required) {
      throw new ComplianceValidationError(`${field} is required.`);
    }
    return "";
  }
  if (typeof value !== "string") {
    throw new ComplianceValidationError(`${field} must be a string.`);
  }
  const trimmed = value.trim();
  if (required && !trimmed) {
    throw new ComplianceValidationError(`${field} is required.`);
  }
  if (maxLength && trimmed.length > maxLength) {
    throw new ComplianceValidationError(
      `${field} must be at most ${maxLength} characters.`
    );
  }
  return trimmed;
};

const validateEnum = (value, allowed, fieldName, fallback) => {
  if (value === undefined || value === null || value === "") {
    return fallback;
  }
  if (!allowed.includes(value)) {
    throw new ComplianceValidationError(
      `${fieldName} must be one of: ${allowed.join(", ")}.`
    );
  }
  return value;
};

const toObjectId = (value, fieldName = "id") => {
  if (!value || !mongoose.isValidObjectId(String(value))) {
    throw new ComplianceValidationError(`${fieldName} is not valid.`);
  }
  return String(value);
};

const escapeRegex = (value) =>
  String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

module.exports = {
  ComplianceValidationError,
  hasOwn,
  parseDateOnly,
  formatDateOnly,
  normalizeString,
  validateEnum,
  toObjectId,
  escapeRegex,
};

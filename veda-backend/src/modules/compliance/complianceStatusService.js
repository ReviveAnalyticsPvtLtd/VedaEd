const { DUE_SOON_DAYS } = require("./complianceConstants");

const DAY_MS = 24 * 60 * 60 * 1000;

const startOfUtcDay = (value) => {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
  );
};

const daysUntilExpiry = (expiryDate, now = new Date()) => {
  const expiry = startOfUtcDay(expiryDate);
  const today = startOfUtcDay(now);
  if (!expiry || !today) return null;
  return Math.round((expiry.getTime() - today.getTime()) / DAY_MS);
};

const computeRequirementStatus = ({
  overrideStatus,
  hasCurrentDocument,
  expiryDate,
  now = new Date(),
}) => {
  if (overrideStatus === "Not Applicable") {
    return {
      status: "Not Applicable",
      daysUntilExpiry: expiryDate ? daysUntilExpiry(expiryDate, now) : null,
      hasCurrentDocument: Boolean(hasCurrentDocument),
    };
  }

  if (!hasCurrentDocument) {
    return {
      status: "Missing",
      daysUntilExpiry: expiryDate ? daysUntilExpiry(expiryDate, now) : null,
      hasCurrentDocument: false,
    };
  }

  const days = expiryDate ? daysUntilExpiry(expiryDate, now) : null;
  if (days === null) {
    return {
      status: "Due Soon",
      daysUntilExpiry: null,
      hasCurrentDocument: true,
    };
  }

  if (days < 0) {
    return { status: "Expired", daysUntilExpiry: days, hasCurrentDocument: true };
  }

  if (days <= DUE_SOON_DAYS) {
    return { status: "Due Soon", daysUntilExpiry: days, hasCurrentDocument: true };
  }

  return { status: "Compliant", daysUntilExpiry: days, hasCurrentDocument: true };
};

const computeDocumentStatus = ({ expiryDate, now = new Date() }) => {
  if (!expiryDate) return { status: "Valid", daysUntilExpiry: null };
  const days = daysUntilExpiry(expiryDate, now);
  if (days === null) return { status: "Valid", daysUntilExpiry: null };
  if (days < 0) return { status: "Expired", daysUntilExpiry: days };
  if (days <= DUE_SOON_DAYS) return { status: "Due Soon", daysUntilExpiry: days };
  return { status: "Valid", daysUntilExpiry: days };
};

module.exports = {
  DAY_MS,
  DUE_SOON_DAYS,
  startOfUtcDay,
  daysUntilExpiry,
  computeRequirementStatus,
  computeDocumentStatus,
};

const mongoose = require("mongoose");

const escapeRegex = (value) =>
  String(value == null ? "" : value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const normalizeEmail = (value) =>
  String(value == null ? "" : value)
    .trim()
    .toLowerCase();

const emailCaseInsensitiveRegex = (normalizedEmail) =>
  new RegExp(`^${escapeRegex(normalizedEmail)}$`, "i");

async function findUserByEmail(UserModel, rawEmail, populateField = null) {
  const normalized = normalizeEmail(rawEmail);
  if (!normalized) return null;

  let query = UserModel.findOne({ email: normalized });
  if (populateField) query = query.populate(populateField);
  let user = await query;

  if (!user) {
    let ciQuery = UserModel.findOne({ email: emailCaseInsensitiveRegex(normalized) });
    if (populateField) ciQuery = ciQuery.populate(populateField);
    user = await ciQuery;
  }

  return user;
}

async function findExistingUserForEmail(UserModel, rawEmail, excludeQuery = null) {
  const normalized = normalizeEmail(rawEmail);
  if (!normalized) return null;

  let excludeFilter = {};
  if (excludeQuery) {
    if (
      typeof excludeQuery === "string" ||
      excludeQuery instanceof mongoose.Types.ObjectId ||
      excludeQuery?._bsontype === "ObjectID" ||
      excludeQuery?._bsontype === "ObjectId"
    ) {
      excludeFilter = { _id: { $ne: excludeQuery } };
    } else if (typeof excludeQuery === "object") {
      excludeFilter = excludeQuery;
    }
  }

  const filter = {
    email: emailCaseInsensitiveRegex(normalized),
    ...excludeFilter,
  };

  return UserModel.findOne(filter).select("_id email roleId refId schoolId").lean();
}

module.exports = {
  escapeRegex,
  normalizeEmail,
  emailCaseInsensitiveRegex,
  findUserByEmail,
  findExistingUserForEmail,
};

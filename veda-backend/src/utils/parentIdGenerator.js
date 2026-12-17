const ParentIdCounter = require("../models/ParentIdCounter");
const Parent = require("../modules/parents/parentModel");
const AdmissionApplication = require("../modules/admission/admissionApplicationModel");

const yearPattern = (year) => new RegExp(`^PRN-?${year}-?(\\d+)$`, 'i');

async function computeMaxParentSeq(year) {
  const pattern = yearPattern(year);
  let maxSeq = 0;

  const parents = await Parent.find({ parentId: { $regex: `^PRN-?${year}-?` } })
    .select("parentId")
    .lean();

  for (const p of parents) {
    if (p.parentId) {
      const match = p.parentId.match(pattern);
      if (match) maxSeq = Math.max(maxSeq, parseInt(match[1], 10));
    }
  }

  const applications = await AdmissionApplication.find({ "parents.parentId": { $regex: `^PRN-?${year}-?` } })
    .select("parents.parentId")
    .lean();

  for (const a of applications) {
    if (a.parents?.parentId) {
      const match = a.parents.parentId.match(pattern);
      if (match) maxSeq = Math.max(maxSeq, parseInt(match[1], 10));
    }
  }

  return maxSeq;
}

async function ensureCounterInitialized(year) {
  const existing = await ParentIdCounter.findOne({ year });
  if (existing) return;

  const maxSeq = await computeMaxParentSeq(year);

  try {
    await ParentIdCounter.create({ year, seq: maxSeq });
  } catch (err) {
    if (err.code !== 11000) throw err;
  }
}

async function syncParentIdCounter(year) {
  const maxSeq = await computeMaxParentSeq(year);
  await ParentIdCounter.findOneAndUpdate(
    { year },
    { $max: { seq: maxSeq } },
    { upsert: true }
  );
}

/**
 * Generates the next Parent ID robustly across the entire system.
 * Format: PRN-YYYY-NNNN (e.g. PRN-2026-0001)
 */
async function generateNextParentId() {
  const year = new Date().getFullYear();
  await ensureCounterInitialized(year);

  let doc = await ParentIdCounter.findOneAndUpdate(
    { year },
    { $inc: { seq: 1 } },
    { new: true, upsert: true }
  );

  let candidate = `PRN-${year}-${String(doc.seq).padStart(4, "0")}`;
  const exists = await Parent.exists({ parentId: candidate });
  if (exists) {
    await syncParentIdCounter(year);
    doc = await ParentIdCounter.findOneAndUpdate(
      { year },
      { $inc: { seq: 1 } },
      { new: true, upsert: true }
    );
    candidate = `PRN-${year}-${String(doc.seq).padStart(4, "0")}`;
  }

  return candidate;
}

async function peekNextParentId() {
  const year = new Date().getFullYear();
  await ensureCounterInitialized(year);
  const doc = await ParentIdCounter.findOne({ year }).select("seq").lean();
  const nextSeq = (doc?.seq || 0) + 1;
  return `PRN-${year}-${String(nextSeq).padStart(4, "0")}`;
}

/**
 * Generates a contiguous block of Parent IDs atomically in one update.
 * Eliminates N round-trips to MongoDB during bulk imports.
 */
async function generateNextParentIdBlock(count) {
  if (!count || count <= 0) return [];
  const year = new Date().getFullYear();
  await ensureCounterInitialized(year);

  const allocate = async () => {
    const doc = await ParentIdCounter.findOneAndUpdate(
      { year },
      { $inc: { seq: count } },
      { new: true, upsert: true }
    );
    const endSeq = doc.seq;
    const startSeq = endSeq - count + 1;
    const ids = [];
    for (let s = startSeq; s <= endSeq; s++) {
      ids.push(`PRN-${year}-${String(s).padStart(4, "0")}`);
    }
    return ids;
  };

  let ids = await allocate();
  const collision = await Parent.exists({ parentId: { $in: ids } });
  if (collision) {
    await syncParentIdCounter(year);
    ids = await allocate();
  }
  return ids;
}

module.exports = { generateNextParentId, peekNextParentId, generateNextParentIdBlock };

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const multer = require("multer");

const {
  ALLOWED_EXTENSIONS,
  ALLOWED_MIME_TYPES,
  MAX_UPLOAD_BYTES,
} = require("../../middleware/upload");

const DEFAULT_STORAGE_DIR = path.resolve(
  __dirname,
  "../../../storage/compliance"
);
const storageDir = process.env.COMPLIANCE_UPLOAD_DIR
  ? path.resolve(process.env.COMPLIANCE_UPLOAD_DIR)
  : DEFAULT_STORAGE_DIR;

fs.mkdirSync(storageDir, { recursive: true });

const STORED_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,199}$/;

const sanitizeOriginalName = (name) => {
  const normalised = String(name || "").replace(/\\/g, "/");
  const base = path.posix.basename(normalised);
  const cleaned = base
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim()
    .slice(0, 255);
  return cleaned || "document";
};

const extensionOf = (name) =>
  path.extname(String(name || "")).toLowerCase();

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, storageDir),
  filename: (req, file, cb) => {
    const extension = extensionOf(file.originalname);
    const safeExtension = ALLOWED_EXTENSIONS.has(extension) ? extension : "";
    cb(null, `${crypto.randomUUID()}${safeExtension}`);
  },
});

const fileFilter = (req, file, cb) => {
  const extension = extensionOf(file.originalname);
  const extensionAllowed = ALLOWED_EXTENSIONS.has(extension);
  const mimeAllowed = ALLOWED_MIME_TYPES.has(file.mimetype);
  const genericMime =
    !file.mimetype || file.mimetype === "application/octet-stream";

  if (extensionAllowed && (mimeAllowed || genericMime)) {
    return cb(null, true);
  }

  return cb(
    new Error(
      "Unsupported file type. Allowed: PDF, PNG, JPG, DOC, DOCX, TXT, PPT, PPTX, XLS, XLSX."
    )
  );
};

const upload = multer({
  storage,
  limits: { fileSize: MAX_UPLOAD_BYTES },
  fileFilter,
});

const uploadSingleDocument = (fieldName) => (req, res, next) => {
  upload.single(fieldName)(req, res, (error) => {
    if (error) {
      const message =
        error.name === "MulterError"
          ? error.message
          : error.message || "File upload failed";
      return res.status(400).json({ success: false, message });
    }
    return next();
  });
};

const resolveStoredFilePath = (storedName) => {
  if (typeof storedName !== "string") return null;
  const name = storedName.trim();
  if (!STORED_NAME_PATTERN.test(name)) return null;
  const resolved = path.resolve(storageDir, name);
  if (path.dirname(resolved) !== storageDir) return null;
  return resolved;
};

const removeStoredFile = async (storedName) => {
  const filePath = resolveStoredFilePath(storedName);
  if (!filePath) return false;
  try {
    await fs.promises.unlink(filePath);
    return true;
  } catch (error) {
    if (error.code === "ENOENT") return false;
    throw error;
  }
};

const storedFileExists = async (storedName) => {
  const filePath = resolveStoredFilePath(storedName);
  if (!filePath) return null;
  try {
    // lstat (not stat) so a symlink inside the directory can never be used to
    // read a file outside it.
    const stat = await fs.promises.lstat(filePath);
    return stat.isFile() ? filePath : null;
  } catch (error) {
    return null;
  }
};

module.exports = {
  storageDir,
  upload,
  uploadSingleDocument,
  sanitizeOriginalName,
  resolveStoredFilePath,
  removeStoredFile,
  storedFileExists,
};

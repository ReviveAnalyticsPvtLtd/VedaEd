const { ComplianceValidationError } = require("./complianceValidation");

class ComplianceConflictError extends Error {
  constructor(message, code = "CONFLICT") {
    super(message);
    this.name = "ComplianceConflictError";
    this.status = 409;
    this.code = code;
  }
}

const sendError = (res, error, context) => {
  if (error instanceof ComplianceConflictError) {
    return res.status(error.status).json({
      success: false,
      code: error.code,
      message: error.message,
    });
  }
  if (error instanceof ComplianceValidationError) {
    return res.status(400).json({
      success: false,
      code: error.code,
      message: error.message,
    });
  }
  if (error?.name === "ValidationError") {
    return res.status(400).json({
      success: false,
      code: "VALIDATION_ERROR",
      message: error.message,
    });
  }
  if (error?.name === "CastError") {
    return res.status(400).json({
      success: false,
      code: "VALIDATION_ERROR",
      message: `Invalid value for ${error.path}.`,
    });
  }
  if (error?.code === 11000) {
    return res.status(409).json({
      success: false,
      code: "CONFLICT",
      message:
        "The change conflicts with an existing record. Refresh and try again.",
    });
  }
  console.error(`${context}:`, error);
  return res.status(500).json({
    success: false,
    message: "Internal Server Error",
  });
};

module.exports = { ComplianceConflictError, sendError };

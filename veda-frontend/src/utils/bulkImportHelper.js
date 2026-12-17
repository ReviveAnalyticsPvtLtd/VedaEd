import * as XLSX from "xlsx";

/**
 * Reads an uploaded .xlsx, .xls, or .csv file into an array of non-empty row objects.
 */
export function parseSpreadsheetFile(file) {
  return new Promise((resolve, reject) => {
    if (!file) {
      resolve([]);
      return;
    }
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const workbook = XLSX.read(evt.target.result, { type: "array" });
        const sheetName = workbook.SheetNames[0];
        if (!sheetName) {
          resolve([]);
          return;
        }
        const worksheet = workbook.Sheets[sheetName];
        const data = XLSX.utils.sheet_to_json(worksheet);
        const nonEmptyRows = Array.isArray(data)
          ? data.filter(
              (row) =>
                row &&
                typeof row === "object" &&
                Object.values(row).some(
                  (v) => v !== null && v !== undefined && String(v).trim() !== ""
                )
            )
          : [];
        resolve(nonEmptyRows);
      } catch (err) {
        reject(err);
      }
    };
    reader.onerror = () => reject(new Error("Failed to read spreadsheet file"));
    reader.readAsArrayBuffer(file);
  });
}

/**
 * Formats a consistent import status banner message and severity prefix.
 */
export function formatBulkImportMessage({
  imported = [],
  skipped = [],
  errors = [],
  message = "",
  unitLabel = "added",
} = {}) {
  const base =
    message ||
    `Import complete: ${imported.length} ${unitLabel}, ${skipped.length} skipped (already exists), ${errors.length} error(s)`;

  const parts = [base];
  if (skipped.length > 0) {
    parts.push(`Skipped: ${skipped.map((s) => s.name || "?").join(", ")}`);
  }
  if (errors.length > 0) {
    const details = errors
      .slice(0, 5)
      .map((err) => (err.reason ? `${err.name || "?"} (${err.reason})` : err.name || "?"));
    const suffix = errors.length > 5 ? ` (+${errors.length - 5} more)` : "";
    parts.push(`Errors: ${details.join(", ")}${suffix}`);
  }

  const fullText = parts.join(" | ");
  if (imported.length === 0 && errors.length > 0) {
    return `❌ ${fullText}`;
  }
  if (imported.length > 0 && errors.length === 0) {
    return `✅ ${fullText}`;
  }
  return `⚠️ ${fullText}`;
}

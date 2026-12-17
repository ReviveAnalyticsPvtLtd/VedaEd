import { useEffect, useRef } from "react";

const PERMISSION_FIELDS = ["view", "create", "edit", "delete"];

export default function PermissionMatrix({
  permissions = [],
  onChange,
  readOnly = false,
  title = "Permission Review",
}) {
  const rows = permissions.length ? permissions : [];
  const selectAllRef = useRef(null);

  const totalCount = rows.length * PERMISSION_FIELDS.length;
  const selectedCount = rows.reduce(
    (count, row) =>
      count + PERMISSION_FIELDS.filter((field) => !!row[field]).length,
    0
  );
  const allSelected = totalCount > 0 && selectedCount === totalCount;
  const partiallySelected = selectedCount > 0 && !allSelected;

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = partiallySelected;
    }
  }, [partiallySelected]);

  const toggle = (index, field) => {
    if (readOnly || !onChange) return;
    const next = rows.map((row, i) =>
      i === index ? { ...row, [field]: !row[field] } : row
    );
    onChange(next);
  };

  const toggleAll = () => {
    if (readOnly || !onChange || totalCount === 0) return;
    const nextValue = !allSelected;
    onChange(
      rows.map((row) => ({
        ...row,
        ...PERMISSION_FIELDS.reduce(
          (acc, field) => ({ ...acc, [field]: nextValue }),
          {}
        ),
      }))
    );
  };

  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
      <div className="px-5 py-4 border-b border-gray-100 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
        <div>
          <h3 className="text-base font-semibold text-indigo-900">{title}</h3>
          <p className="text-xs text-gray-500 mt-1">
            Controls module-level record and operational actions: <strong>View</strong> (view pages, lists &amp; exports),{" "}
            <strong>Create</strong> (add or import records), <strong>Edit</strong> (update details, status &amp; assignments),{" "}
            and <strong>Delete</strong> (remove records). <strong>Students</strong> governs student/parent record actions, while{" "}
            <strong>SIS</strong> governs classes, timetables, staff &amp; attendance.
          </p>
        </div>
        <label className="inline-flex items-center gap-2 text-sm text-gray-600 cursor-pointer whitespace-nowrap">
          <input
            ref={selectAllRef}
            type="checkbox"
            checked={allSelected}
            disabled={readOnly || totalCount === 0}
            onChange={toggleAll}
            aria-label="Select all permissions"
            className="w-4 h-4 rounded border-gray-300 text-indigo-600
              focus:ring-indigo-500 cursor-pointer disabled:cursor-default"
          />
          <span>Select All</span>
        </label>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gray-50 text-left text-gray-600">
              <th className="px-5 py-3 font-medium">Module</th>
              <th className="px-4 py-3 font-medium text-center w-20">View</th>
              <th className="px-4 py-3 font-medium text-center w-20">Create</th>
              <th className="px-4 py-3 font-medium text-center w-20">Edit</th>
              <th className="px-4 py-3 font-medium text-center w-20">Delete</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={row.module} className="border-t border-gray-100">
                <td className="px-5 py-3 font-medium text-gray-800">{row.module}</td>
                {PERMISSION_FIELDS.map((field) => (
                  <td key={field} className="px-4 py-3 text-center">
                    <input
                      type="checkbox"
                      checked={!!row[field]}
                      disabled={readOnly}
                      onChange={() => toggle(index, field)}
                      className="w-4 h-4 rounded border-gray-300 text-indigo-600
                        focus:ring-indigo-500 cursor-pointer disabled:cursor-default"
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

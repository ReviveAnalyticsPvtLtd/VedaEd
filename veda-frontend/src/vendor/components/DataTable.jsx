import React from "react";
import EmptyState from "./EmptyState";

export default function DataTable({ columns = [], rows = [], rowKey, compact = false, emptyTitle, emptyMessage }) {
  const cellPad = compact ? "px-[7px] py-2 text-[12px]" : "px-2.5 py-2.5 text-[13px]";
  const headPad = compact ? "px-[7px] py-2 text-[11px]" : "px-2.5 py-2.5 text-[12px]";
  return (
    <div className="w-full overflow-auto">
      <table className="w-full border-collapse text-left [font-variant-numeric:tabular-nums]">
        <thead>
          <tr>
            {columns.map((col) => (
              <th key={col.key || col.label} scope="col" className={`${headPad} whitespace-nowrap border-b border-[#e4e4e7] bg-[#fafafa] font-semibold text-[#52525b] ${col.align === "right" ? "text-right" : ""} ${columns.indexOf(col) === 0 ? "pl-2" : ""}`} style={col.width ? { width: col.width } : undefined}>
                {col.headerRender ? col.headerRender() : col.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={columns.length} className="border-b border-[#e4e4e7]">
                <EmptyState title={emptyTitle} message={emptyMessage} />
              </td>
            </tr>
          ) : (
            rows.map((row, idx) => (
              <tr key={rowKey ? rowKey(row, idx) : row.id || idx} className="hover:bg-[#fafafa]">
                {columns.map((col, cIdx) => (
                  <td key={col.key || col.label} className={`${cellPad} border-b border-[#e4e4e7] align-middle ${compact ? "" : "h-11"} ${col.align === "right" ? "text-right" : ""} ${cIdx === 0 ? "pl-2" : ""}`}>
                    {col.render ? col.render(row) : row[col.key]}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

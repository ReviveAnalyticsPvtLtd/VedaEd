import React from "react";

export default function Pagination({ page, totalPages, totalRecords, pageSize, onPageChange }) {
  const from = totalRecords === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, totalRecords);
  return (
    <div className="my-3.5 flex flex-wrap items-center justify-between gap-2.5 text-[12px] text-[#71717a]">
      <span>{from}–{to} of {totalRecords} records</span>
      <div className="flex items-center gap-[5px]">
        <button className="rounded border border-[#e4e4e7] bg-white px-[11px] py-[7px] text-[#3f3f46] hover:bg-[#f4f4f5] disabled:cursor-default disabled:opacity-50" onClick={() => onPageChange(page - 1)} disabled={page <= 1}>Previous</button>
        <span>Page {page} of {totalPages || 1}</span>
        <button className="rounded border border-[#e4e4e7] bg-white px-[11px] py-[7px] text-[#3f3f46] hover:bg-[#f4f4f5] disabled:cursor-default disabled:opacity-50" onClick={() => onPageChange(page + 1)} disabled={page >= totalPages}>Next</button>
      </div>
    </div>
  );
}

import React from "react";
export default function EmptyState({ title = "No matching records", message = "Try changing the selected filters." }) {
  return <div className="border-b border-[#e4e4e7] px-3 py-[38px] text-center text-[#71717a]"><h3 className="mb-[5px] text-[15px] font-semibold text-[#18181b]">{title}</h3><p className="text-[12px] text-[#71717a]">{message}</p></div>;
}

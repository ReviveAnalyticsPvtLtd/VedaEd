import React from "react";
export default function LoadingState({ label = "Loading..." }) {
  return <div className="border-b border-[#e4e4e7] px-3 py-[38px] text-center text-[#71717a]" role="status" aria-live="polite"><h3 className="mb-[5px] text-[15px] font-semibold text-[#18181b]">{label}</h3><p className="text-[12px] text-[#71717a]">Please wait.</p></div>;
}

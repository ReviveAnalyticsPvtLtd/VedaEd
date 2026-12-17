import React from "react";

export default function StatusBadge({ value }) {
  const v = String(value || "");
  const green = ["Active", "Enabled", "Success", "Completed"].includes(v);
  const amber = ["In progress", "Pending", "Planned"].includes(v);
  const red = ["Inactive", "Disabled", "Failed"].includes(v);
  const dot = green ? "bg-[#15803d]" : red ? "bg-[#b91c1c]" : amber ? "bg-[#b45309]" : "bg-[#71717a]";
  return (
    <span className="whitespace-nowrap">
      <span className={`mr-1.5 inline-block h-[7px] w-[7px] rounded-full align-[1px] ${dot}`} aria-hidden="true" />
      {v || "—"}
    </span>
  );
}

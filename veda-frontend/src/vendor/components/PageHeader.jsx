import React from "react";

export default function PageHeader({ title, right = null, subtitle = null }) {
  return (
    <div className="mb-4 flex flex-wrap items-baseline justify-between gap-4">
      <div>
        <h1 className="m-0 text-[28px] font-semibold leading-[1.2] tracking-[-0.035em] text-[#18181b]">{title}</h1>
        {subtitle ? <div className="text-[12px] text-[#71717a]">{subtitle}</div> : null}
      </div>
      {right ? <div>{right}</div> : null}
    </div>
  );
}

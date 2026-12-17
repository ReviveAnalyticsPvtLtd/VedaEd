import React from "react";

export default function ChartPanel({ title, subtitle, right, children, summary }) {
  return (
    <section className="min-w-0 rounded-md border border-[#e4e4e7] bg-white p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="m-0 text-[20px] font-semibold leading-[1.3] text-[#18181b]">{title}</h2>
          {subtitle ? <span className="text-[12px] text-[#71717a]">{subtitle}</span> : null}
        </div>
        {right || null}
      </div>
      {children}
      {summary ? <p className="mt-2.5 text-[12px] text-[#71717a]">{summary}</p> : null}
    </section>
  );
}

import React from "react";

export default function Panel({ title, subtitle, right, children, className = "" }) {
  return (
    <section className={`min-w-0 rounded-md border border-[#e4e4e7] bg-white p-5 ${className}`.trim()}>
      {(title || right || subtitle) && (
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            {title ? <h2 className="m-0 text-[20px] font-semibold leading-[1.3] text-[#18181b]">{title}</h2> : null}
            {subtitle ? <span className="text-[12px] text-[#71717a]">{subtitle}</span> : null}
          </div>
          {right || null}
        </div>
      )}
      {children}
    </section>
  );
}

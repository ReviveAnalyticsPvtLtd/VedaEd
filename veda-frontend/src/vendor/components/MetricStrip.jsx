import React from "react";

export default function MetricStrip({ items = [] }) {
  const cols = items.length === 3 ? "grid-cols-3 max-[1050px]:grid-cols-2 max-[740px]:grid-cols-1"
    : items.length === 5 ? "grid-cols-5 max-[1200px]:grid-cols-3 max-[740px]:grid-cols-1"
    : items.length === 6 ? "grid-cols-6 max-[1400px]:grid-cols-3 max-[740px]:grid-cols-1"
    : "grid-cols-4 max-[1050px]:grid-cols-2 max-[740px]:grid-cols-1";
  return (
    <div className={`mb-5 grid rounded-md border border-[#e4e4e7] bg-white py-4 ${cols}`}>
      {items.map((item, idx) => {
        const Tag = item.onClick ? "button" : "div";
        return (
          <Tag key={item.label} className={`min-w-0 border-0 bg-transparent px-5 py-[5px] text-left ${idx !== 0 ? "border-l border-[#e4e4e7] max-[740px]:border-l-0 max-[740px]:border-t" : ""} ${item.onClick ? "cursor-pointer hover:bg-[#faf9ff]" : "cursor-default"}`} onClick={item.onClick} type={item.onClick ? "button" : undefined}>
            <span className="text-[13px] font-medium text-[#3f3f46]">{item.label}</span>
            <span className="block text-[28px] font-semibold leading-[1.4] tracking-[-0.045em] text-[#18181b] [font-variant-numeric:tabular-nums]">{item.value}</span>
            {item.context ? <span className="text-[12px] text-[#71717a]">{item.context}</span> : null}
          </Tag>
        );
      })}
    </div>
  );
}

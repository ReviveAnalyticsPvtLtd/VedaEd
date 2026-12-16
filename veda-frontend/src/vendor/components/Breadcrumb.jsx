import React from "react";
import { Link } from "react-router-dom";

export default function Breadcrumb({ items = [] }) {
  return (
    <div className="mb-3 text-[13px] text-[#71717a]" aria-label="Breadcrumb">
      {items.map((item, i) => {
        const last = i === items.length - 1;
        return (
          <span key={`${item.label}-${i}`}>
            {i > 0 ? " / " : ""}
            {last || !item.to ? <strong className="font-[550] text-[#18181b]">{item.label}</strong> : <Link className="border-0 bg-transparent p-0 font-medium text-[#4c20e9] hover:underline" to={item.to}>{item.label}</Link>}
          </span>
        );
      })}
    </div>
  );
}

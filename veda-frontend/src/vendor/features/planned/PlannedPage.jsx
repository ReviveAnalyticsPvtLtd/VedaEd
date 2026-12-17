import React from "react";
import { useParams } from "react-router-dom";
import Breadcrumb from "../../components/Breadcrumb";
import PageHeader from "../../components/PageHeader";
import { PLANNED_NAV } from "../../app/vendorConstants";

export default function PlannedPage() {
  const { name } = useParams();
  const title = decodeURIComponent(name || "Planned capability");
  const description = PLANNED_NAV[title] || "This capability is planned for a later stage.";
  return (
    <>
      <Breadcrumb items={[{ label: "Vendor Management", to: "/vendor/overview" }, { label: title }]} />
      <PageHeader title={title} />
      <div className="mt-6 max-w-[650px] border-t border-[#e4e4e7] pt-5">
        <h2>{title} is planned</h2>
        <p>This capability is not available in Stage 1. No platform records can be changed here.</p>
        <ul>
          <li>{description}</li>
          <li>Read-only UI placeholder only; no fabricated data or actions.</li>
        </ul>
      </div>
    </>
  );
}

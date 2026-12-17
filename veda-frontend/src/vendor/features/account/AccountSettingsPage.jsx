import React from "react";
import Breadcrumb from "../../components/Breadcrumb";
import PageHeader from "../../components/PageHeader";
import Panel from "../../components/Panel";

export default function AccountSettingsPage() {
  return (
    <>
      <Breadcrumb items={[{ label: "Vendor Management", to: "/vendor/overview" }, { label: "Settings" }]} />
      <PageHeader title="Account settings" subtitle="Manage your vendor workspace preferences." />
      <Panel title="Profile">
        <dl className="grid max-w-[900px] grid-cols-2 gap-x-7 gap-y-0 max-[740px]:grid-cols-1">
          <div className="border-b border-[#e4e4e7] py-[13px]"><dt>Name</dt><dd>Vendor Admin</dd></div>
          <div className="border-b border-[#e4e4e7] py-[13px]"><dt>Team</dt><dd>VedaSchool team</dd></div>
          <div className="border-b border-[#e4e4e7] py-[13px]"><dt>Role</dt><dd>Vendor Administrator (demo)</dd></div>
          <div className="border-b border-[#e4e4e7] py-[13px]"><dt>Workspace</dt><dd>VedaEd Vendor Management</dd></div>
        </dl>
        <p className="text-[12px] text-[#71717a]" style={{ marginTop: 12 }}>Profile editing and authentication are not connected in this UI-first phase.</p>
      </Panel>
    </>
  );
}

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import Breadcrumb from "../../components/Breadcrumb";
import PageHeader from "../../components/PageHeader";
import DataTable from "../../components/DataTable";
import StatusBadge from "../../components/StatusBadge";
import LoadingState from "../../components/LoadingState";
import ErrorState from "../../components/ErrorState";
import EmptyState from "../../components/EmptyState";
import { fetchSchoolDetail } from "../../api/vendorApi";

const TABS = ["Overview", "Workspace", "Administrators", "School account counts", "Onboarding", "Modules", "Activity", "Usage & Engagement", "Business Contacts", "User Statistics", "Subscription", "Billing", "Support"];
const PLANNED_TABS = new Set(["Usage & Engagement", "Business Contacts", "User Statistics", "Subscription", "Billing", "Support"]);

export default function SchoolDetailsPage() {
  const { schoolId } = useParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useState("Overview");
  const inflight = useRef(false);

  const load = useCallback(async ({ silent = false } = {}) => {
    if (inflight.current) return;
    inflight.current = true;
    if (!silent) setLoading(true);
    try {
      const res = await fetchSchoolDetail(schoolId);
      setData(res);
      setError("");
    } catch (e) {
      if (!silent) setError(e.message || "Could not load school details.");
    } finally {
      if (!silent) setLoading(false);
      inflight.current = false;
    }
  }, [schoolId]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const id = setInterval(() => load({ silent: true }), 30000);
    return () => clearInterval(id);
  }, [load]);

  if (loading && !data) return <LoadingState label="Loading school details..." />;
  if (error && !data) return <ErrorState message={error} />;
  if (!data?.school) return <ErrorState title="School not found" message="The requested school record could not be found." />;

  const { school, detail } = data;

  const renderTab = () => {
    if (PLANNED_TABS.has(tab)) {
      return (
        <div className="mt-6 max-w-[650px] border-t border-[#e4e4e7] pt-5">
          <h2>{tab} is planned</h2>
          <p>This capability is not available in this phase. No school records can be changed here.</p>
        </div>
      );
    }
    switch (tab) {
      case "Overview":
        return (
          <dl className="grid max-w-[900px] grid-cols-2 gap-x-7 gap-y-0 max-[740px]:grid-cols-1">
            {[
              ["School ID", school.id],
              ["School name", school.name],
              ["Location", school.location || "Unavailable"],
              ["School type", school.schoolType || "Unavailable"],
              ["Education board", school.board || "Unavailable"],
              ["Registered on", school.registeredOn || "Unavailable"],
              ["Operational status", <StatusBadge value={school.status} />],
              ["Setup progress", school.setupProgress || "Unavailable"],
              ["User accounts (count)", Number(school.usersCount || 0).toLocaleString("en-IN")],
              ["Last activity (last login, proxy)", school.lastActivity || "No recorded activity"],
            ].map(([k, v]) => (
              <div className="border-b border-[#e4e4e7] py-[13px]" key={k}><dt>{k}</dt><dd>{v}</dd></div>
            ))}
          </dl>
        );
      case "Workspace": {
        const workspaces = detail?.workspaces || [];
        return workspaces.length ? (
          <DataTable
            columns={[
              { key: "id", label: "Workspace ID" },
              { key: "school", label: "School" },
              { key: "status", label: "Workspace status", render: (r) => <StatusBadge value={r.status} /> },
            ]}
            rows={workspaces.map((w) => ({ ...w, school: w.school || school.name }))}
            rowKey={(r, i) => r.id || `${r.school}-${i}`}
          />
        ) : (
          <EmptyState title="No associated workspace" message="Workspace relationship is unavailable." />
        );
      }
      case "Administrators":
        return (
          <>
            {detail?.administratorsStatus === "unavailable_public" && (
              <div className="my-3 border-l-[3px] border-[#d4d4d8] bg-[#fafafa] px-3.5 py-3 text-[13px] text-[#3f3f46]" style={{ marginBottom: 12 }}>Administrator personal details are hidden in the public portal.</div>
            )}
            <DataTable
              columns={[
                { key: "name", label: "Name" },
                { key: "role", label: "Role" },
                { key: "status", label: "Account status", render: (r) => <StatusBadge value={r.status} /> },
              ]}
              rows={detail?.administrators || []}
              rowKey={(r, i) => `${r.name}-${i}`}
              emptyTitle="No administrator details available"
              emptyMessage="Administrator details are not exposed in the public portal."
            />
          </>
        );
      case "School account counts":
        return (
          <>
            <p className="text-[12px] text-[#71717a]" style={{ marginBottom: 10 }}>Role-wise school account counts (read-only aggregate). This is not a user directory.</p>
            <DataTable
              columns={[
                { key: "role", label: "Role" },
                { key: "count", label: "Accounts", align: "right", render: (r) => Number(r.count || 0).toLocaleString("en-IN") },
              ]}
              rows={detail?.accountCounts || []}
              rowKey={(r) => r.role}
            />
          </>
        );
      case "Onboarding":
        return (
          <>
            <h2 style={{ marginBottom: 6 }}>{school.setupProgress || "Unavailable"}</h2>
            <p className="text-[12px] text-[#71717a]">Onboarding state is derived from available records (rule: onboardingCompleted/isCompleted).</p>
            <DataTable
              columns={[
                { key: "step", label: "Setup step" },
                { key: "status", label: "Status", render: (r) => r.status === "Completed" ? <><span className="font-semibold text-[#15803d]">✓</span> Completed</> : <StatusBadge value={r.status} /> },
              ]}
              rows={detail?.onboardingSteps || []}
              rowKey={(r) => r.step}
            />
          </>
        );
      case "Modules":
        return (
          <>
            <p className="text-[12px] text-[#71717a]" style={{ marginBottom: 10 }}>Module availability shown only where verified from configuration.</p>
            {(!detail?.modules || detail.modules.length === 0) ? (
              <EmptyState title="Module information unavailable" message="No verified module configuration was found for this school." />
            ) : (
              <DataTable
                columns={[
                  { key: "name", label: "Module" },
                  { key: "enabled", label: "Availability", render: (r) => <StatusBadge value={r.enabled ? "Enabled" : "Disabled"} /> },
                ]}
                rows={detail.modules}
                rowKey={(r) => r.name}
              />
            )}
          </>
        );
      case "Activity":
        return (
          <>
            <dl className="grid max-w-[900px] grid-cols-2 gap-x-7 gap-y-0 max-[740px]:grid-cols-1">
              <div className="border-b border-[#e4e4e7] py-[13px]"><dt>Last activity (last login, proxy)</dt><dd>{detail?.activity?.lastActivity || "No recorded activity"}</dd></div>
              <div className="border-b border-[#e4e4e7] py-[13px]"><dt>Active users (last 30 days, proxy)</dt><dd>{Number(detail?.activity?.activeUsers30d || 0).toLocaleString("en-IN")}</dd></div>
              <div className="border-b border-[#e4e4e7] py-[13px]"><dt>Successful logins (30 days)</dt><dd>Unavailable (no login event history)</dd></div>
            </dl>
            <p style={{ marginTop: 12 }}><Link className="border-0 bg-transparent p-0 text-left font-medium text-[#4c20e9] hover:underline" to={`/vendor/usage?school=${encodeURIComponent(school.id)}`}>View school usage</Link></p>
          </>
        );
      default:
        return null;
    }
  };

  return (
    <>
      <Breadcrumb items={[{ label: "Vendor Management", to: "/vendor/overview" }, { label: "Schools", to: "/vendor/schools" }, { label: school.name }]} />
      <div style={{ marginBottom: 12 }}><Link className="border-0 bg-transparent p-0 text-left text-[13px] font-medium !text-[#2563eb] underline-offset-2 hover:!text-[#1d4ed8] hover:underline" to="/vendor/schools">← Back to schools</Link></div>
      <PageHeader title={school.name} right={<StatusBadge value={school.status} />} subtitle={`${school.id} · ${school.location || "Location unavailable"}`} />
      <div className="mt-3 mb-5 flex gap-5 overflow-auto border-b border-[#e4e4e7]" aria-label="School detail sections">
        {TABS.map((t) => (
          <button key={t} type="button" data-tab={t} className={`whitespace-nowrap border-0 border-b-2 bg-white px-0 py-2 text-[13px] font-medium ${t === tab ? "border-[#4c20e9] text-[#4c20e9]" : "border-transparent text-[#3f3f46]"}`} aria-pressed={t === tab} onClick={() => setTab(t)}>
            {t}{PLANNED_TABS.has(t) ? " (planned)" : ""}
          </button>
        ))}
      </div>
      {renderTab()}
    </>
  );
}

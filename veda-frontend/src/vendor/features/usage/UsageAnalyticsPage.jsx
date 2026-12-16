import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import Breadcrumb from "../../components/Breadcrumb";
import PageHeader from "../../components/PageHeader";
import MetricStrip from "../../components/MetricStrip";
import ChartPanel from "../../components/ChartPanel";
import Panel from "../../components/Panel";
import DataTable from "../../components/DataTable";
import LoadingState from "../../components/LoadingState";
import ErrorState from "../../components/ErrorState";
import EmptyState from "../../components/EmptyState";
import EChart from "../../components/EChart";
import { fetchUsage, fetchSchools } from "../../api/vendorApi";

export default function UsageAnalyticsPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [schools, setSchools] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [school, setSchool] = useState(searchParams.get("school") || "");
  const [from, setFrom] = useState(() => { const d = new Date(); d.setDate(d.getDate() - 29); return d.toISOString().slice(0,10); });
  const [to, setTo] = useState(() => new Date().toISOString().slice(0,10));
  const inflight = useRef(false);

  useEffect(() => { setSchool(searchParams.get("school") || ""); }, [searchParams]);

  const params = useMemo(() => ({ from, to, ...(school ? { schoolId: school } : {}) }), [from, to, school]);

  const load = useCallback(async ({ silent = false } = {}) => {
    if (inflight.current) return;
    inflight.current = true;
    if (!silent) setLoading(true);
    try {
      const [usageRes, schoolsRes] = await Promise.all([fetchUsage(params), fetchSchools({ limit: 100 })]);
      setData(usageRes);
      setSchools(schoolsRes?.items || []);
      setError("");
    } catch (e) {
      if (!silent) setError(e.message || "Could not load usage analytics.");
    } finally {
      if (!silent) setLoading(false);
      inflight.current = false;
    }
  }, [params]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const id = setInterval(() => load({ silent: true }), 30000);
    return () => clearInterval(id);
  }, [load]);

  const validRange = from && to && from <= to;
  const clear = () => { const d = new Date(); const t = d.toISOString().slice(0,10); d.setDate(d.getDate()-29); setFrom(d.toISOString().slice(0,10)); setTo(t); setSchool(""); };

  if (loading && !data) return <><Breadcrumb items={[{ label: "Vendor Management", to: "/vendor/overview" }, { label: "Usage Analytics" }]} /><PageHeader title="Usage analytics" /><LoadingState label="Loading usage analytics..." /></>;
  if (error && !data) return <><Breadcrumb items={[{ label: "Vendor Management", to: "/vendor/overview" }, { label: "Usage Analytics" }]} /><PageHeader title="Usage analytics" /><ErrorState message={error} /></>;
  if (!data) return <><Breadcrumb items={[{ label: "Vendor Management", to: "/vendor/overview" }, { label: "Usage Analytics" }]} /><PageHeader title="Usage analytics" /><ErrorState message="Usage data unavailable." /></>;

  const { meta = {}, summary = {}, moduleUsage = {}, schoolUsage = [], loginActivity = {} } = data;
  const moduleItems = Array.isArray(moduleUsage) ? moduleUsage : (moduleUsage.items || []);
  const loginItems = Array.isArray(loginActivity) ? loginActivity : (loginActivity.items || []);
  const moduleUnavailable = moduleUsage?.status === "unavailable" || moduleItems.length === 0;
  const loginUnavailable = loginActivity?.status === "unavailable" || loginItems.length === 0;

  const moduleUsageOption = {
    grid: { top: 10, right: 20, bottom: 10, left: 140 },
    tooltip: { trigger: "axis", axisPointer: { type: "shadow" } },
    xAxis: { type: "value", minInterval: 1, axisLabel: { fontSize: 11 }, splitLine: { lineStyle: { color: "#eee" } } },
    yAxis: { type: "category", data: moduleItems.map((d) => d.module), axisLabel: { fontSize: 11 }, axisTick: { show: false } },
    series: [{
      name: "Unique users",
      type: "bar",
      data: moduleItems.map((d) => d.uniqueUsers),
      itemStyle: { color: "#4c20e9", borderRadius: [0, 3, 3, 0] },
      barMaxWidth: 24,
    }],
  };

  const schoolUsageOption = {
    grid: { top: 10, right: 16, bottom: 56, left: 40 },
    tooltip: { trigger: "axis", axisPointer: { type: "shadow" } },
    xAxis: {
      type: "category",
      data: schoolUsage.map((d) => d.school),
      axisLabel: { fontSize: 10, rotate: 30, interval: 0, overflow: "truncate", width: 80 },
      axisTick: { show: false },
    },
    yAxis: { type: "value", minInterval: 1, axisLabel: { fontSize: 11 }, splitLine: { lineStyle: { color: "#eee" } } },
    series: [{
      name: "Active users (proxy)",
      type: "bar",
      data: schoolUsage.map((d) => d.activeUsers),
      itemStyle: { color: "#4c20e9", borderRadius: [3, 3, 0, 0] },
      barMaxWidth: 36,
    }],
  };

  return (
    <>
      <Breadcrumb items={[{ label: "Vendor Management", to: "/vendor/overview" }, { label: "Usage Analytics" }]} />
      <PageHeader title="Usage analytics" right={<span className="inline-flex items-center gap-2 rounded border border-[#e4e4e7] bg-[#fafafa] px-2 py-1 text-[12px] text-[#71717a]">Live data (proxy where noted)</span>} />

      <div className="mb-4 flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-[12px] text-[#52525b]">School
          <select className="min-h-[34px] rounded-[5px] border border-[#d4d4d8] bg-white px-[9px] py-1.5 text-[13px] text-[#3f3f46]" value={school} onChange={(e) => setSchool(e.target.value)}>
            <option value="">All schools</option>
            {schools.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-[12px] text-[#52525b]">From
          <input className="min-h-[34px] rounded-[5px] border border-[#d4d4d8] bg-white px-[9px] py-1.5 text-[13px] text-[#3f3f46]" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1 text-[12px] text-[#52525b]">To
          <input className="min-h-[34px] rounded-[5px] border border-[#d4d4d8] bg-white px-[9px] py-1.5 text-[13px] text-[#3f3f46]" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
        <button className="rounded border border-[#e4e4e7] bg-white px-[11px] py-[7px] text-[#3f3f46] hover:bg-[#f4f4f5]" type="button" onClick={clear}>Clear filters</button>
      </div>

      {!validRange && <div className="my-3 border-l-[3px] border-[#d4d4d8] bg-[#fafafa] px-3.5 py-3 text-[13px] text-[#3f3f46]">Choose a valid start and end date.</div>}

      <MetricStrip items={[
        { label: "Active users (last login)", value: Number(summary.activeUsers || 0).toLocaleString("en-IN"), context: "Proxy: users with lastLogin in period" },
        { label: "Engaged schools", value: Number(summary.engagedSchools || 0).toLocaleString("en-IN"), context: "Schools with active users in period" },
        { label: "Successful logins", value: "Unavailable", context: "No login event history in database" },
      ]} />

      <p className="text-[12px] text-[#71717a]" style={{ marginTop: -8, marginBottom: 16 }}>{meta.note || "Active users are based on lastLogin (proxy)."} Login counts, login trends, and module usage are unavailable because the existing database does not contain required historical events.</p>

      {validRange ? (
        <div className="grid grid-cols-2 gap-5 max-[1050px]:grid-cols-1">
          <ChartPanel title="Module usage" subtitle="Unavailable (no module-access event tracking)">
            {moduleUnavailable ? <EmptyState title="Module usage unavailable" message="The existing database does not track module-access events." /> : (
              <div style={{ width: "100%", height: 280 }}>
                <EChart option={moduleUsageOption} />
              </div>
            )}
          </ChartPanel>

          <ChartPanel title="School usage" subtitle="Active users by school (last-login proxy)">
            {schoolUsage.length ? (
              <div style={{ width: "100%", height: 280 }}>
                <EChart option={schoolUsageOption} />
              </div>
            ) : <EmptyState title="No school usage data" message="No last-login activity found for the selected filter/period." />}
          </ChartPanel>

          <ChartPanel title="Login activity" subtitle="Unavailable (no login event history)">
            {loginUnavailable ? <EmptyState title="Login trend unavailable" message="Successful login counts and trends are unavailable because the existing database does not store login events." /> : null}
          </ChartPanel>

          <Panel title="School activity" subtitle="Selected period (proxy)">
            {schoolUsage.length === 0 ? <EmptyState title="No school usage data" message="No data for the selected school filter." /> : (
              <DataTable
                columns={[
                  { key: "school", label: "School", render: (r) => <button className="border-0 bg-transparent p-0 text-left font-medium text-[#4c20e9] hover:underline" onClick={() => navigate(`/vendor/schools/${r.schoolId}`)}>{r.school}</button> },
                  { key: "activeUsers", label: "Active users (proxy)", align: "right" },
                  { key: "logins", label: "Logins", align: "right", render: () => "Unavailable" },
                ]}
                rows={schoolUsage}
                rowKey={(r) => r.schoolId}
              />
            )}
          </Panel>
        </div>
      ) : null}
    </>
  );
}

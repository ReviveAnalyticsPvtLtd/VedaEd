import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import Breadcrumb from "../../components/Breadcrumb";
import PageHeader from "../../components/PageHeader";
import MetricStrip from "../../components/MetricStrip";
import ChartPanel from "../../components/ChartPanel";
import Panel from "../../components/Panel";
import DataTable from "../../components/DataTable";
import StatusBadge from "../../components/StatusBadge";
import LoadingState from "../../components/LoadingState";
import ErrorState from "../../components/ErrorState";
import EmptyState from "../../components/EmptyState";
import EChart from "../../components/EChart";
import { fetchOverview, fetchSchools } from "../../api/vendorApi";

const PERIODS = [
  { label: "Last 30 days", value: "30" },
  { label: "Last 7 days", value: "7" },
  { label: "Last 14 days", value: "14" },
  { label: "Last 44 days", value: "44" },
];

const toIsoDate = (d) => d.toISOString().slice(0, 10);
const rangeFromPeriod = (days) => {
  const to = new Date();
  const from = new Date();
  from.setDate(to.getDate() - (Number(days) - 1));
  return { from: toIsoDate(from), to: toIsoDate(to) };
};

export default function OverviewPage() {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [schools, setSchools] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [scope, setScope] = useState("all");
  const [period, setPeriod] = useState("30");
  const [grain, setGrain] = useState("week");
  const [moreOpen, setMoreOpen] = useState(false);
  const [location, setLocation] = useState("");
  const [status, setStatus] = useState("");
  const [onboarding, setOnboarding] = useState("");
  const inflight = useRef(false);

  const params = useMemo(() => {
    const { from, to } = rangeFromPeriod(period);
    const grainMap = { daily: "day", weekly: "week", monthly: "month", day: "day", week: "week", month: "month" };
    return {
      from,
      to,
      grain: grainMap[String(grain).toLowerCase()] || "week",
      ...(scope !== "all" ? { schoolId: scope } : {}),
    };
  }, [period, grain, scope]);

  const load = useCallback(async ({ silent = false } = {}) => {
    if (inflight.current) return;
    inflight.current = true;
    if (!silent) setLoading(true);
    try {
      const [overviewRes, schoolsRes] = await Promise.all([fetchOverview(params), fetchSchools({ limit: 100 })]);
      setData(overviewRes);
      setSchools(schoolsRes?.items || []);
      setError("");
    } catch (e) {
      if (!silent) setError(e.message || "Could not load overview data.");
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

  const locations = useMemo(() => [...new Set(schools.map((s) => s.location).filter((l) => l && l !== "Unavailable"))], [schools]);
  const filteredSchoolCount = useMemo(() => schools.filter((s) => (!location || s.location === location) && (!status || s.status === status) && (!onboarding || s.onboardingStatus === onboarding)).length, [schools, location, status, onboarding]);

  const reset = () => { setScope("all"); setPeriod("30"); setGrain("Weekly"); setLocation(""); setStatus(""); setOnboarding(""); };

  if (loading && !data) return <><Breadcrumb items={[{ label: "Vendor Management" }, { label: "Overview" }]} /><PageHeader title="Overview" right={<span className="inline-flex items-center gap-2 rounded border border-[#e4e4e7] bg-[#fafafa] px-2 py-1 text-[12px] text-[#71717a]">Live data</span>} /><LoadingState label="Loading overview..." /></>;
  if (error && !data) return <><Breadcrumb items={[{ label: "Vendor Management" }, { label: "Overview" }]} /><PageHeader title="Overview" /><ErrorState message={error} /></>;
  if (!data) return <><Breadcrumb items={[{ label: "Vendor Management" }, { label: "Overview" }]} /><PageHeader title="Overview" /><ErrorState message="Overview data is unavailable." /></>;

  const { meta = {}, kpis = {}, registrationTrend = [], engagementTrend = [], onboardingStatus: onboardingBars = [], roleEngagement = [], needsAttention = [], recentSchools = [] } = data;

  const metrics = [
    { label: "Total schools", value: Number(kpis.totalSchools?.value || 0).toLocaleString("en-IN"), context: kpis.totalSchools?.context || "", onClick: () => navigate("/vendor/schools") },
    { label: "Active schools", value: Number(kpis.activeSchools?.value || 0).toLocaleString("en-IN"), context: kpis.activeSchools?.context || "Operational/activated", onClick: () => navigate("/vendor/schools?status=Active") },
    { label: "Created schools", value: Number(kpis.createdSchools?.value || 0).toLocaleString("en-IN"), context: kpis.createdSchools?.context || "Created, not yet activated", onClick: () => navigate("/vendor/schools?status=Created") },
    { label: "Inactive schools", value: Number(kpis.inactiveSchools?.value || 0).toLocaleString("en-IN"), context: kpis.inactiveSchools?.context || "Current operational status", onClick: () => navigate("/vendor/schools?status=Inactive") },
    { label: "Onboarding completion", value: kpis.onboardingCompletion?.value ?? "Unavailable", context: kpis.onboardingCompletion?.context || "", onClick: () => navigate("/vendor/schools") },
    { label: "Active users (last login)", value: Number(kpis.activeUsers?.value || 0).toLocaleString("en-IN"), context: kpis.activeUsers?.context || "Proxy metric", onClick: () => navigate("/vendor/usage") },
  ];

  const registrationOption = {
    grid: { top: 16, right: 16, bottom: 24, left: 36 },
    tooltip: { trigger: "axis" },
    xAxis: { type: "category", data: registrationTrend.map((d) => d.label), axisLabel: { fontSize: 11 }, axisTick: { show: false } },
    yAxis: { type: "value", minInterval: 1, axisLabel: { fontSize: 11 }, splitLine: { lineStyle: { color: "#eee" } } },
    series: [{ name: "Schools", type: "line", smooth: true, data: registrationTrend.map((d) => d.schools), symbol: "circle", symbolSize: 5, lineStyle: { color: "#4c20e9", width: 2 }, itemStyle: { color: "#4c20e9" } }],
  };

  const engagementOption = {
    grid: { top: 16, right: 16, bottom: 24, left: 36 },
    tooltip: { trigger: "axis" },
    xAxis: { type: "category", data: engagementTrend.map((d) => d.label), axisLabel: { fontSize: 11 }, axisTick: { show: false } },
    yAxis: { type: "value", minInterval: 1, axisLabel: { fontSize: 11 }, splitLine: { lineStyle: { color: "#eee" } } },
    series: [{ name: "Active users (proxy)", type: "line", smooth: true, data: engagementTrend.map((d) => d.activeUsers), symbol: "circle", symbolSize: 5, lineStyle: { color: "#4c20e9", width: 2 }, itemStyle: { color: "#4c20e9" } }],
  };

  const onboardingOption = {
    grid: { top: 10, right: 20, bottom: 10, left: 100 },
    tooltip: { trigger: "axis", axisPointer: { type: "shadow" } },
    xAxis: { type: "value", minInterval: 1, axisLabel: { fontSize: 11 }, splitLine: { lineStyle: { color: "#eee" } } },
    yAxis: { type: "category", data: onboardingBars.map((d) => d.name), axisLabel: { fontSize: 12 }, axisTick: { show: false } },
    series: [{
      name: "Schools",
      type: "bar",
      data: onboardingBars.map((d) => ({ value: d.value, itemStyle: { color: d.color || "#4c20e9", borderRadius: [0, 3, 3, 0] } })),
      barMaxWidth: 28,
    }],
  };

  const roleEngagementOption = {
    grid: { top: 10, right: 24, bottom: 10, left: 120 },
    tooltip: { trigger: "axis", axisPointer: { type: "shadow" }, valueFormatter: (v) => `${v}%` },
    xAxis: { type: "value", min: 0, max: 100, axisLabel: { fontSize: 11, formatter: "{value}%" }, splitLine: { lineStyle: { color: "#eee" } } },
    yAxis: { type: "category", data: roleEngagement.map((d) => d.role), axisLabel: { fontSize: 12 }, axisTick: { show: false } },
    series: [{
      name: "Engagement",
      type: "bar",
      data: roleEngagement.map((d) => d.engagement),
      itemStyle: { color: "#4c20e9", borderRadius: [0, 3, 3, 0] },
      barMaxWidth: 24,
    }],
  };

  return (
    <>
      <Breadcrumb items={[{ label: "Vendor Management" }, { label: "Overview" }]} />
      <PageHeader title="Overview" right={<span className="inline-flex items-center gap-2 rounded border border-[#e4e4e7] bg-[#fafafa] px-2 py-1 text-[12px] text-[#71717a]">Live data · as of {meta.asOf || "—"}</span>} />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-[12px] text-[#52525b]">
          School scope
          <select className="min-h-[34px] min-w-[200px] rounded-[5px] border border-[#d4d4d8] bg-white px-[9px] py-1.5 text-[13px] text-[#3f3f46]" value={scope} onChange={(e) => setScope(e.target.value)} aria-label="School scope">
            <option value="all">All schools</option>
            {schools.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2 text-[12px] text-[#52525b]">
          Reporting period
          <select className="min-h-[34px] rounded-[5px] border border-[#d4d4d8] bg-white px-[9px] py-1.5 text-[13px] text-[#3f3f46]" value={period} onChange={(e) => setPeriod(e.target.value)} aria-label="Reporting period">
            {PERIODS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
          </select>
        </label>
        {moreOpen && (
          <>
            <label className="flex items-center gap-2 text-[12px] text-[#52525b]">Location
              <select className="min-h-[34px] rounded-[5px] border border-[#d4d4d8] bg-white px-[9px] py-1.5 text-[13px] text-[#3f3f46]" value={location} onChange={(e) => setLocation(e.target.value)}>
                <option value="">All locations</option>
                {locations.map((l) => <option key={l} value={l}>{l}</option>)}
              </select>
            </label>
            <label className="flex items-center gap-2 text-[12px] text-[#52525b]">Status
              <select className="min-h-[34px] rounded-[5px] border border-[#d4d4d8] bg-white px-[9px] py-1.5 text-[13px] text-[#3f3f46]" value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="">All statuses</option>
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </label>
            <label className="flex items-center gap-2 text-[12px] text-[#52525b]">Onboarding
              <select className="min-h-[34px] rounded-[5px] border border-[#d4d4d8] bg-white px-[9px] py-1.5 text-[13px] text-[#3f3f46]" value={onboarding} onChange={(e) => setOnboarding(e.target.value)}>
                <option value="">All statuses</option>
                <option value="Completed">Completed</option>
                <option value="In progress">In progress</option>
                <option value="Not started">Not started</option>
              </select>
            </label>
          </>
        )}
        <button className="min-h-[34px] rounded border border-[#e4e4e7] bg-white px-[11px] py-[7px] text-[13px] text-[#3f3f46] hover:bg-[#f4f4f5]" type="button" onClick={() => setMoreOpen((v) => !v)}>More filters{[location, status, onboarding].filter(Boolean).length ? ` (${[location, status, onboarding].filter(Boolean).length})` : ""}</button>
        <button className="ml-auto border-0 bg-transparent p-0 text-left text-[13px] font-medium text-[#4c20e9] hover:underline" type="button" onClick={reset}>Reset</button>
      </div>

      <MetricStrip items={metrics} />

      <div className="grid grid-cols-2 gap-5 max-[1050px]:grid-cols-1">
        <ChartPanel title="School registration trend" right={
          <select aria-label="Chart interval" className="min-h-[34px] rounded-[5px] border border-[#d4d4d8] bg-white px-[9px] py-1.5 text-[13px] text-[#3f3f46]" value={grain} onChange={(e) => setGrain(e.target.value)}>
            <option value="day">Daily</option><option value="week">Weekly</option><option value="month">Monthly</option>
          </select>
        }>
          {registrationTrend.length ? (
            <div style={{ width: "100%", height: 240 }}>
              <EChart option={registrationOption} />
            </div>
          ) : <EmptyState title="No registration data" message="No schools were registered in the selected period." />}
        </ChartPanel>

        <ChartPanel title="User activity trend" subtitle="Users with last login in period (proxy)">
          {engagementTrend.length ? (
            <div style={{ width: "100%", height: 240 }}>
              <EChart option={engagementOption} />
            </div>
          ) : <EmptyState title="No activity data" message="No last-login activity found in the selected period." />}
        </ChartPanel>

        <ChartPanel title="School onboarding status" subtitle="Current status">
          <div style={{ width: "100%", height: 240 }}>
            <EChart option={onboardingOption} />
          </div>
        </ChartPanel>

        <ChartPanel title="User engagement by role" subtitle="Based on last login (proxy)">
          {roleEngagement.length ? (
            <div style={{ width: "100%", height: 240 }}>
              <EChart option={roleEngagementOption} />
            </div>
          ) : <EmptyState title="Role engagement unavailable" message="No role activity data available." />}
        </ChartPanel>

        <Panel title="Needs attention">
          {needsAttention.length ? needsAttention.map((item) => (
            <button key={item.label} className="flex w-full items-center justify-between gap-3 border-0 border-b border-[#e4e4e7] bg-transparent px-0 py-3 text-left text-[13px] text-[#3f3f46] hover:bg-[#faf9ff]" type="button" onClick={() => navigate("/vendor/schools")}>
              <span>{item.label}</span>
              <span className="min-w-[24px] text-right font-semibold text-[#18181b]">{item.count}</span>
              <span aria-hidden="true">›</span>
            </button>
          )) : <EmptyState title="No alerts" message="No attention items right now." />}
        </Panel>

        <Panel title="Latest registered schools" right={<button className="border-0 bg-transparent p-0 text-left font-medium text-[#4c20e9] hover:underline" type="button" onClick={() => navigate("/vendor/schools")}>View all schools</button>}>
          <DataTable
            compact
            columns={[
              { key: "name", label: "School name", render: (r) => <button className="border-0 bg-transparent p-0 text-left font-medium text-[#4c20e9] hover:underline" onClick={() => navigate(`/vendor/schools/${r.id}`)}>{r.name}</button> },
              { key: "registeredOn", label: "Registered on" },
              { key: "setupProgress", label: "Setup progress", render: (r) => r.setupProgress === "Completed" ? <><span className="font-semibold text-[#15803d]">✓</span> Completed</> : r.setupProgress },
              { key: "status", label: "Status", render: (r) => <StatusBadge value={r.status} /> },
            ]}
            rows={recentSchools}
            rowKey={(r) => r.id}
          />
        </Panel>
      </div>
    </>
  );
}

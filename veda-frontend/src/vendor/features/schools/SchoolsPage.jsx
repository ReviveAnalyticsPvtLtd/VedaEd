import React, { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import Breadcrumb from "../../components/Breadcrumb";
import PageHeader from "../../components/PageHeader";
import DataTable from "../../components/DataTable";
import Pagination from "../../components/Pagination";
import StatusBadge from "../../components/StatusBadge";
import LoadingState from "../../components/LoadingState";
import ErrorState from "../../components/ErrorState";
import EmptyState from "../../components/EmptyState";
import { fetchSchools } from "../../api/vendorApi";

const PAGE_SIZE = 10;

export default function SchoolsPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState(searchParams.get("status") || "");
  const [onboarding, setOnboarding] = useState("");
  const [sortKey, setSortKey] = useState("registeredOn");
  const [sortDir, setSortDir] = useState("desc");
  const [page, setPage] = useState(1);
  const inflight = useRef(false);
  const debounceRef = useRef(null);
  const [debouncedQ, setDebouncedQ] = useState("");

  useEffect(() => { setStatus(searchParams.get("status") || ""); }, [searchParams]);

  useEffect(() => {
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => setDebouncedQ(q.trim()), 300);
    return () => clearTimeout(debounceRef.current);
  }, [q]);

  useEffect(() => { setPage(1); }, [debouncedQ, status, onboarding, sortKey, sortDir]);

  const load = useCallback(async ({ silent = false } = {}) => {
    if (inflight.current) return;
    inflight.current = true;
    if (!silent) setLoading(true);
    try {
      const res = await fetchSchools({
        q: debouncedQ || undefined,
        status: status || undefined,
        onboarding: onboarding || undefined,
        sortBy: sortKey,
        sortDir,
        page,
        limit: PAGE_SIZE,
      });
      setItems(res.items || []);
      setTotal(Number(res.total || 0));
      setError("");
    } catch (e) {
      if (!silent) setError(e.message || "Could not load schools.");
    } finally {
      if (!silent) setLoading(false);
      inflight.current = false;
    }
  }, [debouncedQ, status, onboarding, sortKey, sortDir, page]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const id = setInterval(() => load({ silent: true }), 30000);
    return () => clearInterval(id);
  }, [load]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const pageSafe = Math.min(page, totalPages);

  const toggleSort = (key) => {
    if (sortKey === key) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else { setSortKey(key); setSortDir("asc"); }
  };
  const sortLabel = (label, key) => (
    <button className="border-0 bg-transparent p-0 text-left font-medium text-inherit hover:underline"  onClick={() => toggleSort(key)}>
      {label}{sortKey === key ? (sortDir === "asc" ? " ↑" : " ↓") : ""}
    </button>
  );

  const clear = () => { setQ(""); setStatus(""); setOnboarding(""); setSortKey("registeredOn"); setSortDir("desc"); setPage(1); };

  return (
    <>
      <Breadcrumb items={[{ label: "Vendor Management", to: "/vendor/overview" }, { label: "Schools" }]} />
      <PageHeader title="Schools" subtitle="Live school directory (read-only)" />

      <div className="mb-4 flex flex-wrap items-end gap-3">
        <label className="flex min-w-[210px] flex-1 flex-col gap-1 text-[12px] text-[#52525b]">Search schools
          <input className="min-h-[34px] rounded-[5px] border border-[#d4d4d8] bg-white px-[9px] py-1.5 text-[13px] text-[#3f3f46]" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name or school ID" />
        </label>
        <label className="flex flex-col gap-1 text-[12px] text-[#52525b]">Status
          <select className="min-h-[34px] rounded-[5px] border border-[#d4d4d8] bg-white px-[9px] py-1.5 text-[13px] text-[#3f3f46]" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All statuses</option>
            <option value="Active">Active</option>
            <option value="Inactive">Inactive</option>
            <option value="Created">Created</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-[12px] text-[#52525b]">Onboarding
          <select className="min-h-[34px] rounded-[5px] border border-[#d4d4d8] bg-white px-[9px] py-1.5 text-[13px] text-[#3f3f46]" value={onboarding} onChange={(e) => setOnboarding(e.target.value)}>
            <option value="">All statuses</option>
            <option value="Completed">Completed</option>
            <option value="Incomplete">Incomplete</option>
            <option value="In progress">In progress</option>
            <option value="Not started">Not started</option>
          </select>
        </label>
        <button className="rounded border border-[#e4e4e7] bg-white px-[11px] py-[7px] text-[#3f3f46] hover:bg-[#f4f4f5]" type="button" onClick={clear}>Clear filters</button>
      </div>

      {loading && !items.length && <LoadingState label="Loading schools..." />}
      {error && !items.length && <ErrorState message={error} />}
      {(!loading || items.length > 0) && !error && (
        <>
          <p className="text-[12px] text-[#71717a]" style={{ marginBottom: 8 }}>{total} matching record{total === 1 ? "" : "s"}</p>
          {items.length === 0 ? <EmptyState title="No matching schools" message="Try changing the selected filters." /> : (
            <>
              <DataTable
                columns={[
                  { key: "id", label: "School ID", render: (r) => <span title={r.id}>{String(r.id).slice(-8)}</span> },
                  { key: "name", label: "School name", headerRender: () => sortLabel("School name", "name"), render: (r) => <button className="border-0 bg-transparent p-0 text-left font-medium text-[#4c20e9] hover:underline" onClick={() => navigate(`/vendor/schools/${r.id}`)}>{r.name}</button> },
                  { key: "location", label: "Location" },
                  { key: "registeredOn", label: "Registered on", headerRender: () => sortLabel("Registered on", "registeredOn") },
                  { key: "status", label: "Status", render: (r) => <StatusBadge value={r.status} /> },
                  { key: "setupProgress", label: "Setup progress", render: (r) => r.setupProgress === "Completed" ? <><span className="font-semibold text-[#15803d]">✓</span> Completed</> : r.setupProgress },
                  { key: "usersCount", label: "User accounts", align: "right", render: (r) => <span className="[font-variant-numeric:tabular-nums]">{Number(r.usersCount || 0).toLocaleString("en-IN")}</span> },
                  { key: "lastActivity", label: "Last activity (last login)", render: (r) => r.lastActivity || "No recorded activity" },
                ]}
                rows={items}
                rowKey={(r) => r.id}
              />
              <Pagination page={pageSafe} totalPages={totalPages} totalRecords={total} pageSize={PAGE_SIZE} onPageChange={setPage} />
            </>
          )}
        </>
      )}
    </>
  );
}

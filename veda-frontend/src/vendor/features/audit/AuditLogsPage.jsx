import React, { useCallback, useEffect, useRef, useState } from "react";
import Breadcrumb from "../../components/Breadcrumb";
import PageHeader from "../../components/PageHeader";
import DataTable from "../../components/DataTable";
import Pagination from "../../components/Pagination";
import StatusBadge from "../../components/StatusBadge";
import LoadingState from "../../components/LoadingState";
import ErrorState from "../../components/ErrorState";
import EmptyState from "../../components/EmptyState";
import { fetchAuditLogs } from "../../api/vendorApi";

const PAGE_SIZE = 10;

export default function AuditLogsPage() {
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [statusInfo, setStatusInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(null);
  const inflight = useRef(false);

  const load = useCallback(async ({ silent = false } = {}) => {
    if (inflight.current) return;
    inflight.current = true;
    if (!silent) setLoading(true);
    try {
      const res = await fetchAuditLogs({ page, limit: PAGE_SIZE });
      setItems(res.items || []);
      setTotal(Number(res.total || 0));
      setStatusInfo(res.status ? { status: res.status, message: res.message } : null);
      setError("");
    } catch (e) {
      if (!silent) setError(e.message || "Could not load audit logs.");
    } finally {
      if (!silent) setLoading(false);
      inflight.current = false;
    }
  }, [page]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const id = setInterval(() => load({ silent: true }), 30000);
    return () => clearInterval(id);
  }, [load]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const pageSafe = Math.min(page, totalPages);

  return (
    <>
      <Breadcrumb items={[{ label: "Vendor Management", to: "/vendor/overview" }, { label: "Audit Logs" }]} />
      <PageHeader title="Audit logs" subtitle="Read-only audit records (public portal shows unavailable state)." />

      {statusInfo?.status === "unavailable_public" && (
        <div className="my-3 border-l-[3px] border-[#d4d4d8] bg-[#fafafa] px-3.5 py-3 text-[13px] text-[#3f3f46]" style={{ marginBottom: 16 }}>
          <strong>Audit logs unavailable in public portal.</strong>
          <div>{statusInfo.message || "Internal audit logs are not exposed publicly. A future authenticated vendor portal can provide access."}</div>
        </div>
      )}

      {loading && !statusInfo && <LoadingState label="Loading audit logs..." />}
      {error && <ErrorState message={error} />}
      {!loading && !error && (
        <>
          <p className="text-[12px] text-[#71717a]" style={{ marginBottom: 8 }}>{total} matching record{total === 1 ? "" : "s"}</p>
          {items.length === 0 ? <EmptyState title="No public audit records" message="Audit logs are not available in the public portal." /> : (
            <>
              <DataTable
                columns={[
                  { key: "timestamp", label: "Timestamp" },
                  { key: "actor", label: "Actor" },
                  { key: "action", label: "Action", render: (r) => <button className="border-0 bg-transparent p-0 text-left font-medium text-[#4c20e9] hover:underline" onClick={() => setSelected(r)}>{r.action}</button> },
                  { key: "target", label: "Target" },
                  { key: "outcome", label: "Outcome", render: (r) => <StatusBadge value={r.outcome} /> },
                ]}
                rows={items}
                rowKey={(r) => r.id}
              />
              <Pagination page={pageSafe} totalPages={totalPages} totalRecords={total} pageSize={PAGE_SIZE} onPageChange={setPage} />
            </>
          )}
        </>
      )}

      {selected && (
        <div className="fixed inset-0 z-20 flex justify-end bg-[#18181b35]" onClick={(e) => { if (e.target === e.currentTarget) setSelected(null); }}>
          <section className="h-full w-[min(480px,100%)] overflow-auto bg-white p-6 shadow-[-8px_0_30px_#18181b15]" role="dialog" aria-modal="true" aria-label="Audit record details">
            <div className="flex items-start justify-between gap-4 border-b border-[#e4e4e7] pb-4">
              <div>
                <h2 className="m-0 text-[20px] font-semibold text-[#18181b]">Audit record</h2>
                <span className="text-[12px] text-[#71717a]">{selected.id}</span>
              </div>
              <button className="border-0 bg-white p-1 px-2 text-[23px] leading-none" onClick={() => setSelected(null)} aria-label="Close">×</button>
            </div>
            <dl className="mt-3 grid max-w-[900px] grid-cols-1 gap-x-7 gap-y-0">
              {[['Timestamp', selected.timestamp], ['Actor', selected.actor], ['Action', selected.action], ['Target', selected.target], ['Outcome', <StatusBadge value={selected.outcome} />], ['Record type', 'Read-only']].map(([k,v]) => (
                <div className="border-b border-[#e4e4e7] py-[13px]" key={k}><dt className="text-[12px] text-[#71717a]">{k}</dt><dd className="mt-1 text-[#18181b]">{v}</dd></div>
              ))}
            </dl>
            <p className="mt-3 text-[12px] text-[#71717a]">Audit records cannot be edited or deleted.</p>
          </section>
        </div>
      )}
    </>
  );
}

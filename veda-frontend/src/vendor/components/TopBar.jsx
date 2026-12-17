import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { SCHOOLS } from "../features/schools/data/mockSchools";

function Icon({ name }) {
  const paths = {
    menu: <path d="M4 6h16M4 12h16M4 18h16" />,
    search: <><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 4 4" /></>,
    activity: <path d="M2 12h5l3-8 4 16 3-8h5" />,
    bell: <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" />,
  };
  return <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}

const PAGES = [
  { label: "Overview", to: "/vendor/overview" },
  { label: "Schools", to: "/vendor/schools" },
  { label: "Usage Analytics", to: "/vendor/usage" },
  { label: "Audit Logs", to: "/vendor/audit-logs" },
  { label: "Settings", to: "/vendor/settings" },
  { label: "Modules & Features", to: "/vendor/planned/Modules%20%26%20Features", planned: true },
  { label: "Vendor Team", to: "/vendor/planned/Vendor%20Team", planned: true },
];

export default function TopBar({ onToggleSidebar }) {
  const [panel, setPanel] = useState(null); // 'search' | 'activity' | 'notifications'
  const [q, setQ] = useState("");
  const navigate = useNavigate();

  useEffect(() => {
    function onKey(e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPanel("search"); }
      if (e.key === "Escape") setPanel(null);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const results = useMemo(() => {
    const query = q.trim().toLowerCase();
    const schools = SCHOOLS.filter((s) => !query || `${s.name} ${s.id} ${s.location}`.toLowerCase().includes(query)).slice(0, 8);
    const pages = PAGES.filter((p) => !query || p.label.toLowerCase().includes(query));
    return { schools, pages };
  }, [q]);

  const close = () => { setPanel(null); setQ(""); };
  const go = (to) => { close(); navigate(to); };

  const iconBtn = "grid h-[34px] w-[34px] place-items-center rounded border-0 bg-white text-[#52525b] hover:bg-[#f4f4f5] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4c20e9]";

  return (
    <>
      <header className="sticky top-0 z-[4] flex h-14 items-center gap-4 border-b border-[#e4e4e7] bg-white px-6 max-[740px]:gap-2 max-[740px]:px-2.5">
        <button className={iconBtn} data-toggle aria-label="Toggle sidebar" onClick={onToggleSidebar}><Icon name="menu" /></button>
        <button className="flex h-9 w-[min(440px,70%)] items-center gap-2.5 rounded-[5px] border border-[#e4e4e7] bg-white px-2.5 text-left text-[13px] text-[#71717a] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4c20e9]" data-search onClick={() => setPanel("search")}>
          <Icon name="search" /><span>Search schools or pages</span><kbd className="ml-auto rounded-[3px] border border-[#e4e4e7] px-[5px] py-0.5 font-[11px] [font-family:system-ui] max-[740px]:hidden">Ctrl K</kbd>
        </button>
        <div className="ml-auto flex gap-3">
          <button className={iconBtn} data-feed="activity" title="Recent activity" aria-label="Recent activity" onClick={() => setPanel("activity")}><Icon name="activity" /></button>
          <button className={iconBtn} data-feed="notifications" title="Notifications" aria-label="Notifications" onClick={() => setPanel("notifications")}><Icon name="bell" /></button>
        </div>
      </header>

      {panel && (
        <div className="fixed inset-0 z-20 flex justify-end bg-[#18181b35]" onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
          <section className="h-full w-[min(510px,100%)] overflow-auto bg-white p-6 shadow-[-8px_0_30px_#18181b15]" role="dialog" aria-modal="true" aria-label={panel === "search" ? "Search" : panel === "activity" ? "Recent activity" : "Notifications"}>
            <div className="flex items-start justify-between gap-4 border-b border-[#e4e4e7] pb-4">
              <h2 className="m-0 text-[20px] font-semibold text-[#18181b]">{panel === "search" ? "Search VedaSchool" : panel === "activity" ? "Recent activity" : "Notifications"}</h2>
              <button className="border-0 bg-white p-1 px-2 text-[23px] leading-none" onClick={close} aria-label="Close">×</button>
            </div>

            {panel === "search" && (
              <>
                <input className="mt-4 mb-4 min-h-[34px] w-full rounded-[5px] border border-[#d4d4d8] bg-white px-[9px] py-1.5 text-[13px] text-[#3f3f46]" type="search" placeholder="School name, ID or page" aria-label="Universal search" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
                <div className="max-h-[65vh] overflow-auto">
                  {q.trim() ? (
                    <>
                      <h3 className="mt-[15px] mb-[5px] text-[15px] font-semibold text-[#18181b]">Schools</h3>
                      {results.schools.length ? results.schools.map((s) => (
                        <button key={s.id} className="flex w-full items-center justify-between gap-3 border-0 border-b border-[#e4e4e7] bg-white px-[5px] py-[11px] text-left text-[13px] hover:bg-[#f8f9fb]" onClick={() => go(`/vendor/schools/${s.id}`)}>
                          <span>{s.name}<small className="block text-[11px] text-[#71717a]">{s.id} · {s.location}</small></span><span>›</span>
                        </button>
                      )) : <div className="py-2 text-[12px] text-[#71717a]">No matching schools.</div>}
                    </>
                  ) : null}
                  <h3 className="mt-[15px] mb-[5px] text-[15px] font-semibold text-[#18181b]">Pages</h3>
                  {results.pages.map((p) => (
                    <button key={p.to} className="flex w-full items-center justify-between gap-3 border-0 border-b border-[#e4e4e7] bg-white px-[5px] py-[11px] text-left text-[13px] hover:bg-[#f8f9fb]" onClick={() => go(p.to)}>{p.label}{p.planned ? <small className="ml-2 text-[11px] text-[#71717a]">Planned</small> : null}</button>
                  ))}
                </div>
              </>
            )}

            {panel === "activity" && (
              <>
                <p className="my-3 text-[12px] text-[#71717a]">Illustrative platform events (mock data).</p>
                {SCHOOLS.slice(0, 8).map((s) => (
                  <div className="flex w-full items-center justify-between gap-3 border-b border-[#e4e4e7] bg-white px-[5px] py-[11px] text-left text-[13px]" key={s.id}>
                    <span>School registered<br /><button className="border-0 bg-transparent p-0 text-left font-medium text-[#4c20e9] hover:underline" onClick={() => go(`/vendor/schools/${s.id}`)}>{s.name}</button></span>
                    <small className="text-[11px] text-[#71717a]">{s.registeredOn}</small>
                  </div>
                ))}
              </>
            )}

            {panel === "notifications" && (
              <>
                <p className="my-3 border-l-[3px] border-[#d4d4d8] bg-[#fafafa] px-3.5 py-3 text-[13px] text-[#3f3f46]">Notification delivery and unread tracking are not connected in this UI-first phase. No fabricated notifications are shown.</p>
                <button className="rounded border border-[#e4e4e7] bg-white px-[11px] py-[7px] hover:bg-[#f4f4f5]" onClick={close}>Close</button>
              </>
            )}
          </section>
        </div>
      )}
    </>
  );
}

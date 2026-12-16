import React, { useState } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { VENDOR_LOGO } from "../app/vendorConstants";

const ICONS = {
  Overview: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  Schools: "M3 21V8l9-5 9 5v13 M9 21v-5h6v5 M8 10h1 M15 10h1 M8 13h1 M15 13h1",
  "Usage Analytics": "M3 21h18 M5 17v-5 M12 17V4 M19 17V8",
  "Audit Logs": "M6 3h9l3 3v15H6z M9 10h6 M9 14h6 M9 18h4",
  Settings: "M12 3v3 M12 18v3 M3 12h3 M18 12h3 M5 5l2 2 M17 17l2 2 M19 5l-2 2 M7 17l-2 2 M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8",
  "Modules & Features": "M12 2l10 6-10 6L2 8z M2 12l10 6 10-6 M2 16l10 6 10-6",
  Business: "M3 7h18v14H3z M8 7V3h8v4 M3 12h18",
  "Customer Operations": "M3 12a9 9 0 0 1 18 0v5h-4v-6h4 M3 11h4v6H3z M17 19h-5",
  "Platform Operations": "M3 4h18v6H3z M3 14h18v6H3z M6 7h1 M6 17h1",
  "Vendor Team": "M3 21v-3a5 5 0 0 1 5-5h3a5 5 0 0 1 5 5v3 M9 10a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M18 13l2 2 3-4",
};

function Icon({ name }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className="h-[17px] w-[17px] flex-none">
      <path d={ICONS[name] || ICONS.Overview} />
    </svg>
  );
}

const GROUPS = {
  Business: ["Plans", "Subscriptions", "Billing & Revenue"],
  "Customer Operations": ["Support", "Feedback", "Communication"],
  "Platform Operations": ["System Health", "Integrations", "Release Management"],
};

export default function Sidebar({ collapsed, mobileOpen, onCloseMobile }) {
  const [expanded, setExpanded] = useState({});
  const [profileOpen, setProfileOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  const navBase = `flex h-[38px] w-full items-center gap-2.5 rounded-[3px] border-0 bg-transparent px-2.5 text-left text-[13px] font-medium whitespace-nowrap transition-colors duration-150 hover:bg-[#eeeeef] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4c20e9] ${collapsed ? "justify-center px-0" : ""}`;
  const navActive = "!bg-[#4c20e9] !text-white hover:!bg-[#4c20e9]";
  const navPlanned = "text-[#71717a]";

  const navClass = ({ isActive }) => `${navBase} ${isActive ? navActive : "text-[#3f3f46]"}`;
  const onNav = () => { if (onCloseMobile) onCloseMobile(); };
  const isPlannedActive = (item) => location.pathname === `/vendor/planned/${encodeURIComponent(item)}`;

  return (
    <aside className={`sticky top-0 flex h-screen flex-col overflow-auto border-r border-[#e4e4e7] bg-white px-3 pt-[17px] pb-0 max-[740px]:fixed max-[740px]:z-10 max-[740px]:w-[232px] max-[740px]:shadow-[4px_0_20px_#0002] ${mobileOpen ? "max-[740px]:flex" : "max-[740px]:hidden"} ${collapsed ? "px-[7px] pt-4" : ""}`} id="vendor-sidebar">
      {!collapsed && <img className="mx-auto block w-[194px]" src={VENDOR_LOGO} alt="VedaSchool" />}
      {!collapsed && <div className="px-2.5 pt-3 pb-[22px] text-[12px] text-[#71717a]">Vendor Management</div>}

      <nav aria-label="Main navigation" className="flex-1 overflow-auto">
        <NavLink to="/vendor/overview" className={navClass} onClick={onNav} title={collapsed ? "Overview" : undefined}>
          <Icon name="Overview" />{!collapsed && <span>Overview</span>}
        </NavLink>

        {!collapsed && <div className="mx-2.5 mt-[18px] mb-[5px] text-[10px] font-[650] uppercase tracking-[0.075em] text-[#71717a]">Management</div>}
        <NavLink to="/vendor/schools" className={({ isActive }) => `${navBase} ${(isActive || location.pathname.startsWith('/vendor/schools')) ? navActive : "text-[#3f3f46]"}`} onClick={onNav} title={collapsed ? "Schools" : undefined}>
          <Icon name="Schools" />{!collapsed && <span>Schools</span>}
        </NavLink>

        {!collapsed && <div className="mx-2.5 mt-[18px] mb-[5px] text-[10px] font-[650] uppercase tracking-[0.075em] text-[#71717a]">Product</div>}
        {!collapsed && (
          <button className={`${navBase} ${isPlannedActive("Modules & Features") ? navActive : navPlanned}`} type="button" onClick={() => navigate('/vendor/planned/Modules%20%26%20Features')}>
            <Icon name="Modules & Features" /><span>Modules &amp; Features</span><span className="ml-auto text-[10px]" title="Planned capability" aria-label="Planned capability">·</span>
          </button>
        )}
        <NavLink to="/vendor/usage" className={navClass} onClick={onNav} title={collapsed ? "Usage Analytics" : undefined}>
          <Icon name="Usage Analytics" />{!collapsed && <span>Usage Analytics</span>}
        </NavLink>

        {!collapsed && Object.entries(GROUPS).map(([group, items]) => (
          <React.Fragment key={group}>
            <button className={`${navBase} mt-2 text-[#3f3f46]`} type="button" aria-expanded={!!expanded[group]} onClick={() => setExpanded((p) => ({ ...p, [group]: !p[group] }))}>
              <Icon name={group} /><span>{group}</span><span className="ml-auto">{expanded[group] ? "⌄" : "›"}</span>
            </button>
            {expanded[group] && items.map((item) => {
              const active = isPlannedActive(item);
              return (
                <button key={item} type="button" className={`${navBase} pl-8 text-[13px] ${active ? navActive : navPlanned}`} onClick={() => { navigate(`/vendor/planned/${encodeURIComponent(item)}`); onNav(); }}>
                  <span>{item}</span><span className="ml-auto text-[10px]" title="Planned capability" aria-label="Planned capability">·</span>
                </button>
              );
            })}
          </React.Fragment>
        ))}

        {!collapsed && <div className="mx-2.5 mt-[18px] mb-[5px] text-[10px] font-[650] uppercase tracking-[0.075em] text-[#71717a]">Administration</div>}
        {!collapsed && (
          <button className={`${navBase} ${isPlannedActive("Vendor Team") ? navActive : navPlanned}`} type="button" onClick={() => navigate('/vendor/planned/Vendor%20Team')}>
            <Icon name="Vendor Team" /><span>Vendor Team</span><span className="ml-auto text-[10px]" title="Planned capability" aria-label="Planned capability">·</span>
          </button>
        )}
        <NavLink to="/vendor/audit-logs" className={navClass} onClick={onNav} title={collapsed ? "Audit Logs" : undefined}>
          <Icon name="Audit Logs" />{!collapsed && <span>Audit Logs</span>}
        </NavLink>
        <NavLink to="/vendor/settings" className={navClass} onClick={onNav} title={collapsed ? "Settings" : undefined}>
          <Icon name="Settings" />{!collapsed && <span>Settings</span>}
        </NavLink>
      </nav>

      <div className="mt-3 border-t border-[#e4e4e7] py-3">
        <div className="relative">
          <button type="button" data-account aria-expanded={profileOpen} onClick={() => setProfileOpen((v) => !v)} className={`flex w-full items-center gap-2 border-0 bg-white px-1 py-[5px] text-left ${collapsed ? "justify-center" : ""}`}>
            <span className="grid h-8 w-8 place-items-center rounded-full bg-[#4c20e9] text-[11px] font-semibold text-white">VA</span>
            {!collapsed && (
              <span className="flex flex-col text-[13px] text-[#3f3f46]">
                <strong className="font-semibold">Vendor Admin</strong>
                <small className="text-[11px] text-[#71717a]">VedaSchool team</small>
              </span>
            )}
            {!collapsed && <span className="ml-auto text-[#71717a]">⋯</span>}
          </button>
          {profileOpen && (
            <div className="absolute bottom-12 left-0 right-0 z-[8] min-w-[164px] rounded-[5px] border border-[#e4e4e7] bg-white p-1 shadow-[0_6px_20px_#18181b15]">
              <button type="button" className="block w-full border-0 bg-white px-3 py-[9px] text-left text-[#3f3f46] hover:bg-[#f4f4f5]" onClick={() => { setProfileOpen(false); navigate('/vendor/settings'); onNav(); }}>Account settings</button>
              <button type="button" className="block w-full border-0 bg-white px-3 py-[9px] text-left text-[#3f3f46] hover:bg-[#f4f4f5]" onClick={() => { setProfileOpen(false); navigate('/vendor/sign-out'); onNav(); }}>Sign out</button>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}

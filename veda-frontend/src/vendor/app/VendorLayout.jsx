import React, { useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import Sidebar from "../components/Sidebar";
import TopBar from "../components/TopBar";

export default function VendorLayout() {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();

  return (
    <div className="min-h-screen bg-[#f8f9fb] text-[#18181b] text-[13px] leading-[1.5] [font-family:system-ui,-apple-system,'Segoe_UI',sans-serif] [&_a]:text-inherit [&_a]:no-underline [&_button]:cursor-pointer [&_button]:text-inherit [&_button:disabled]:cursor-not-allowed [&_button:disabled]:opacity-55 [&_input]:text-inherit [&_input]:[font:inherit] [&_select]:text-inherit [&_select]:[font:inherit] [&_img]:block [&_img]:max-w-full [&_h1]:m-0 [&_h1]:text-[28px] [&_h1]:leading-[1.2] [&_h1]:font-semibold [&_h2]:m-0 [&_h2]:text-[20px] [&_h2]:leading-[1.3] [&_h2]:font-semibold [&_h3]:m-0 [&_h3]:text-[15px] [&_h3]:font-semibold [&_p]:m-0">
      <a className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[1000] focus:w-auto focus:h-auto focus:bg-white focus:border-2 focus:border-[#4c20e9] focus:px-3 focus:py-2" href="#vendor-main">Skip to content</a>
      <div className={`grid min-h-screen ${collapsed ? "grid-cols-[64px_minmax(0,1fr)]" : "grid-cols-[240px_minmax(0,1fr)]"} max-[740px]:grid-cols-1`}>
        <Sidebar collapsed={collapsed} mobileOpen={mobileOpen} onCloseMobile={() => setMobileOpen(false)} />
        <div className="min-w-0">
          <TopBar
            onToggleSidebar={() => {
              if (window.innerWidth <= 740) setMobileOpen((v) => !v);
              else setCollapsed((v) => !v);
            }}
          />
          <main className="mx-auto min-w-0 max-w-[1700px] px-[26px] pt-5 pb-11 max-[1100px]:p-5 max-[740px]:p-4" id="vendor-main" key={location.pathname}>
            <Outlet />
          </main>
        </div>
      </div>
    </div>
  );
}

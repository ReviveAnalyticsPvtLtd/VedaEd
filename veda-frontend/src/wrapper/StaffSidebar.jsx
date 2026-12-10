import { useState, useEffect } from "react";
import { useNavigate, useLocation } from "react-router-dom";

import {
  FiBookOpen,
  FiMessageCircle,
  FiCalendar,
  FiChevronDown,
  FiTruck,
  FiSettings,
  FiMenu,
  FiHome,
} from "react-icons/fi";

import SidebarProfile from "../components/common/SidebarProfile";

const MODULES = [
  {
    name: "Teacher SIS",
    icon: <FiBookOpen size={18} />,
    subs: [
      { label: "Dashboard", path: "/teacher" },
      { label: "Classes", path: "/teacher/classes" },
      { label: "Attendance", path: "/teacher/attendance" },
      { label: "Assignments", path: "/teacher/assignment" },
      { label: "Exams", path: "/teacher/exams" },
      { label: "Gradebook", path: "/teacher/gradebook" },
      { label: "Activities", path: "/teacher/activities" },
      { label: "Profile", path: "/teacher/profile" },
    ],
  },
  {
    name: "Communication",
    icon: <FiMessageCircle size={18} />,
    subs: [
      { label: "Logs", path: "/teacher-communication/logs" },
      { label: "Notices", path: "/teacher-communication/notices" },
      { label: "Messages", path: "/teacher-communication/messages" },
      { label: "Complaints", path: "/teacher-communication/complaints" },
    ],
  },
  {
    name: "Calendar",
    icon: <FiCalendar size={18} />,
    subs: [
      { label: "My Calendar", path: "/teacher/calendar" },
    ],
  },
  {
    name: "Fleet Manager",
    icon: <FiTruck size={18} />,
    subs: [
      { label: "Dashboard", path: "/fleet" },
      { label: "Vehicles", path: "/fleet/vehicles" },
      { label: "Maintenance", path: "/fleet/maintenance" },
      { label: "Documents", path: "/fleet/documents" },
      { label: "Expenses", path: "/fleet/expenses" },
      { label: "Fueling", path: "/fleet/fueling" },
      { label: "Driver Allocation", path: "/fleet/driver-allocation" },
    ],
  },
];

export default function StaffSidebar() {
  const [open, setOpen] = useState(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);

  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    document.documentElement.style.setProperty(
      "--sidebar-width",
      isSidebarOpen ? "256px" : "56px"
    );
  }, [isSidebarOpen]);

  // Automatically open the module containing the current route
  useEffect(() => {
    const activeModule = MODULES.find((mod) =>
      mod.subs.some((sub) => sub.path === location.pathname)
    );

    if (activeModule) {
      setOpen(activeModule.name);
    }
  }, [location.pathname]);

  return (
    <aside
      className={`
        ${isSidebarOpen ? "w-64" : "w-14"}
        shrink-0
        bg-white
        shadow-md
        relative
        h-screen
        flex
        flex-col
        pt-16
        overflow-hidden
        transition-all
        duration-300
      `}
    >
      {/* MENU BUTTON */}
      <div className="h-14 shrink-0 flex items-center px-3 bg-white">
        <button
          type="button"
          onClick={() => setIsSidebarOpen(!isSidebarOpen)}
          className="p-2 rounded-md hover:bg-gray-200 transition"
        >
          <FiMenu size={20} />
        </button>
      </div>

      {/* SCROLLABLE MENU */}
      <div
        className="
          flex-1
          min-h-0
          overflow-y-auto
          scrollbar-none
          px-3
        "
      >
        {/* MAIN */}
        {isSidebarOpen && (
          <div className="px-2 text-sm text-gray-500 font-semibold">
            Main
          </div>
        )}

        {/* DASHBOARD */}
        <div
          onClick={() => navigate("/staff-front")}
          className={`
            flex items-center gap-3 px-3 py-2 mt-2
            rounded-lg font-medium cursor-pointer
            transition
            ${
              location.pathname === "/staff-front"
                ? "bg-indigo-600 text-white font-bold"
                : "text-gray-800 hover:bg-blue-50 hover:text-blue-700"
            }
            ${!isSidebarOpen ? "justify-center px-0" : ""}
          `}
        >
          <span className="flex w-6 justify-center">
            <FiHome size={18} />
          </span>

          {isSidebarOpen && <span>Dashboard</span>}
        </div>

        {/* MODULE HEADING */}
        {isSidebarOpen && (
          <div className="px-2 mt-4 mb-2 text-sm text-gray-500 font-semibold">
            Module
          </div>
        )}

        {/* MODULES */}
        <div className="space-y-1">
          {MODULES.map((mod) => {
            const isOpen = open === mod.name;

            return (
              <div key={mod.name}>
                {/* MODULE HEADER */}
                <div
                  className={`
                    flex items-center justify-between
                    px-3 py-3 rounded-lg cursor-pointer
                    ${
                      isOpen
                        ? "bg-indigo-600 text-white font-bold"
                        : "hover:bg-blue-50 hover:text-blue-700"
                    }
                    transition
                    ${!isSidebarOpen ? "justify-center px-0" : ""}
                  `}
                  onClick={() =>
                    setOpen(isOpen ? null : mod.name)
                  }
                >
                  <div className="flex items-center gap-3">
                    <span className="flex w-6 justify-center">
                      {mod.icon}
                    </span>

                    {isSidebarOpen && (
                      <span className="font-medium whitespace-nowrap">
                        {mod.name}
                      </span>
                    )}
                  </div>

                  {isSidebarOpen && (
                    <FiChevronDown
                      className={`
                        transition-transform duration-200
                        ${isOpen ? "rotate-180" : ""}
                      `}
                    />
                  )}
                </div>

                {/* SUB MENU */}
                {isSidebarOpen && isOpen && (
                  <div className="ml-9 mb-1">
                    {mod.subs.map((sub) => {
                      const isActive =
                        location.pathname === sub.path;

                      return (
                        <div
                          key={sub.path}
                          onClick={() => navigate(sub.path)}
                          className={`
                            py-2 px-2 rounded-md text-sm
                            cursor-pointer transition
                            ${
                              isActive
                                ? "bg-indigo-600 text-white font-bold"
                                : "text-gray-600 hover:bg-blue-50 hover:text-blue-700"
                            }
                          `}
                        >
                          {sub.label}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* FIXED BOTTOM SECTION */}
      <div className="shrink-0 bg-white border-t px-3 pb-4">

        {/* SETTINGS */}
        <button
          type="button"
          onClick={() => setSettingsOpen(!settingsOpen)}
          className={`
            flex items-center h-10 w-full rounded-lg
            px-2 gap-3 text-gray-700
            hover:bg-blue-50 hover:text-blue-700 transition-colors mt-2
            ${
              !isSidebarOpen ? "justify-center px-0" : ""
            }
          `}
        >
          <span className="flex w-6 justify-center">
            <FiSettings size={18} />
          </span>

          {isSidebarOpen && <span>Settings</span>}
        </button>

        {/* SETTINGS DROPDOWN */}
        {isSidebarOpen && settingsOpen && (
          <div className="ml-10 mt-2 space-y-2 text-sm text-gray-700">
            <div
              onClick={() =>
                navigate("/teacher/settings/profile")
              }
              className={`
                cursor-pointer px-2 py-1 rounded-md
                ${
                  location.pathname === "/teacher/settings/profile"
                    ? "bg-indigo-600 text-white font-bold"
                    : "hover:bg-blue-50 hover:text-blue-700"
                }
              `}
            >
              Profile Settings
            </div>
          </div>
        )}

        {/* TEACHER PROFILE */}
        <SidebarProfile
          isSidebarOpen={isSidebarOpen}
          role="teacher"
        />
      </div>
    </aside>
  );
}

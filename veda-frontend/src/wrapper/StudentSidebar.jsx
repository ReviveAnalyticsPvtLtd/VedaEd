import { useState, useMemo } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { useAccess } from "../access/useAccess";
import {
  FiBookOpen,
  FiMessageCircle,
  FiCalendar,
  FiTruck,
  FiChevronDown,
  FiSettings,
} from "react-icons/fi";
import SidebarProfile from "../components/common/SidebarProfile";

const MODULES = [
  {
    name: "Student SIS",
    moduleKey: "sis",
    icon: <FiBookOpen />,
    subs: [
      { label: "Dashboard", path: "/student" },
      { label: "My Classes", path: "/student/classes" },
      { label: "Attendance", path: "/student/attendance" },
      { label: "Assignments", path: "/student/assignments" },
      { label: "Exams", path: "/student/exams" },
   
      { label: "Profile", path: "/student/profile" },
    ],
  },
  {
    name: "Communication",
    moduleKey: "communication",
    icon: <FiMessageCircle />,
    subs: [
      { label: "Notices", path: "/student/communication/notices" },
      { label: "Messages", path: "/student/communication/messages" },
      { label: "Complaints", path: "/student/communication/complaints" },
    ],
  },
  {
    name: "Calendar",
    moduleKey: "calendar",
    icon: <FiCalendar />,
    subs: [
      { label: "Academic Calendar", path: "/student/calendar" },
    ],
  },
 
];

export default function StudentSidebar() {
  const [open, setOpen] = useState(null);
  const navigate = useNavigate();
  const location = useLocation();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const { canViewModule } = useAccess();

  const visibleModules = useMemo(
    () =>
      MODULES.filter((mod) => canViewModule(mod.moduleKey || mod.name)).map((mod) =>
        mod.moduleKey === "sis" && !canViewModule("exams")
          ? { ...mod, subs: mod.subs.filter((s) => s.path !== "/student/exams") }
          : mod
      ),
    [canViewModule]
  );

  return (
    <aside className="w-64 bg-white shadow-md overflow-y-auto pt-16 relative">

      {/* Main Section */}
      <div className="px-4 text-sm text-gray-500 font-semibold">
        Main
      </div>

      {/* Dashboard */}
      <div
        onClick={() => navigate("/student-front")}
        className={`px-6 py-2 rounded-lg font-medium cursor-pointer transition ${
          location.pathname === "/student-front"
            ? "bg-indigo-600 text-white font-bold"
            : "text-gray-800 hover:bg-blue-50 hover:text-blue-700"
        }`}
      >
        Dashboard
      </div>

      {/* Module Heading */}
      <div className="px-4 mt-4 text-sm text-gray-500 font-semibold">
        Module
      </div>

      {/* Modules */}
      {visibleModules.map((mod) => (
        <div key={mod.name}>
          <div
            className={`flex items-center justify-between px-4 py-3 cursor-pointer transition ${
              open === mod.name
                ? "bg-indigo-600 text-white font-bold"
                : "hover:bg-blue-50 hover:text-blue-700"
            }`}
            onClick={() => setOpen(open === mod.name ? null : mod.name)}
          >
            <div className="flex items-center gap-3">
              {mod.icon}
              <span className="font-medium">{mod.name}</span>
            </div>
            <FiChevronDown
              className={`transition ${
                open === mod.name ? "rotate-180" : ""
              }`}
            />
          </div>

          {open === mod.name && (
            <div className="ml-8">
              {mod.subs.map((s) => {
                const isActive = location.pathname === s.path;
                return (
                  <div
                    key={s.path}
                    onClick={() => navigate(s.path)}
                    className={`py-2 px-2 rounded-md text-sm cursor-pointer transition ${
                      isActive
                        ? "bg-indigo-600 text-white font-bold"
                        : "text-gray-600 hover:bg-blue-50 hover:text-blue-700"
                    }`}
                  >
                    {s.label}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ))}
      {/* SETTINGS + STUDENT */}
<div className="absolute bottom-4 w-full px-3">
  <button
    onClick={() => setSettingsOpen(!settingsOpen)}
    className="flex items-center h-10 w-full rounded-lg px-2 gap-3
    text-gray-700 hover:bg-blue-50 hover:text-blue-700 transition-colors"
  >
    <span className="flex w-6 justify-center">
      <FiSettings size={18} />
    </span>

    <span>Settings</span>
  </button>

  {settingsOpen && (
    <div className="ml-10 mt-3 space-y-2 text-sm text-gray-700">
      <div
        onClick={() => navigate("/student/settings/profile")}
        className={`cursor-pointer px-2 py-1 rounded-md ${
          location.pathname === "/student/settings/profile"
            ? "bg-indigo-600 text-white font-bold"
            : "hover:bg-blue-50 hover:text-blue-700"
        }`}
      >
        Profile Settings
      </div>

      
    </div>
  )}

  <SidebarProfile isSidebarOpen={true} role="student" />
</div>
    </aside>
  );
}
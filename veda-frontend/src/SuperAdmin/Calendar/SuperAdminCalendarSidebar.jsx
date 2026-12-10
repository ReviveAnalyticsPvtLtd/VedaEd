
import { NavLink, useLocation } from "react-router-dom";
import {
  FiCalendar,
  FiList,
  FiClock,
  FiMenu,
  FiSettings,
} from "react-icons/fi";
import { useEffect, useState } from "react";
import SidebarProfile from "../../components/common/SidebarProfile";

export default function SuperAdminSidebar({
  isSidebarOpen,
  setIsSidebarOpen,
}) {
  const location = useLocation();
  const [settingsOpen, setSettingsOpen] = useState(false);

  useEffect(() => {
    document.documentElement.style.setProperty(
      "--sidebar-width",
      isSidebarOpen ? "256px" : "56px"
    );
  }, [isSidebarOpen]);

  const menuItems = [
    {
      name: "Annual Calendar",
      path: "/superadmin/calendar/annual",
      icon: <FiCalendar size={18} />,
    },
    {
      name: "Event Setup",
      path: "/superadmin/calendar/event-setup",
      icon: <FiList size={18} />,
    },
    {
      name: "Year Setup",
      path: "/superadmin/calendar/year-setup",
      icon: <FiClock size={18} />,
    },
  ];

  const settingsItems = [
    {
      name: "Profile",
      path: "/superadmin/settings/profile",
    },
    {
      name: "Roles & Permissions",
      path: "/superadmin/settings/roles",
    },
    {
      name: "System Settings",
      path: "/superadmin/settings/system",
    },
  ];

  return (
    <div
      className={`fixed top-16 left-0 h-[calc(100vh-64px)]
      bg-white border-r shadow-sm
      transition-all duration-300 z-30
      flex flex-col
      ${isSidebarOpen ? "w-64" : "w-14"}`}
    >
      {/* TOGGLE BUTTON */}
      <button
        onClick={() => setIsSidebarOpen(!isSidebarOpen)}
        className="absolute top-3 left-3 p-2 rounded-md hover:bg-gray-200 transition"
      >
        <FiMenu size={20} />
      </button>

      {/* MAIN MENU */}
      <div className="flex-1 overflow-y-auto mt-14 px-3">
        <ul className="space-y-1">
          {menuItems.map((item) => {
            const isActive = location.pathname.startsWith(item.path);

            return (
              <NavLink
                key={item.path}
                to={item.path}
                className={`flex items-center h-10 rounded-lg transition-all
                ${isSidebarOpen ? "px-3 gap-3" : "px-0 justify-center"}
                ${
                  isActive
                    ? "bg-indigo-600 text-white font-medium"
                    : "hover:bg-blue-50 hover:text-blue-700"
                }`}
              >
                <span className="flex w-6 justify-center">
                  {item.icon}
                </span>

                {isSidebarOpen && (
                  <span className="whitespace-nowrap">
                    {item.name}
                  </span>
                )}
              </NavLink>
            );
          })}
        </ul>
      </div>

      {/* SETTINGS */}
      <div className="shrink-0 px-3 pb-2">
        <button
          onClick={() => setSettingsOpen(!settingsOpen)}
          className={`flex items-center h-10 w-full rounded-lg
          transition-colors
          ${isSidebarOpen ? "px-2 gap-3" : "px-0 justify-center"}
          ${
            location.pathname.includes("/settings")
              ? "bg-indigo-600 text-white font-medium"
              : "hover:bg-blue-50 hover:text-blue-700"
          }`}
        >
          <span className="flex w-6 justify-center">
            <FiSettings size={18} />
          </span>

          {isSidebarOpen && <span>Settings</span>}
        </button>

        {/* SETTINGS SUBMENU */}
        {settingsOpen && isSidebarOpen && (
          <div className="ml-10 mt-2 space-y-2 text-sm text-gray-700">
            {settingsItems.map((item) => (
              <NavLink
                key={item.path}
                to={item.path}
                className={({ isActive }) =>
                  `block ${
                    isActive
                      ? "text-blue-600 font-medium"
                      : "hover:text-blue-600"
                  }`
                }
              >
                {item.name}
              </NavLink>
            ))}
          </div>
        )}
      </div>

      {/* SUPERADMIN PROFILE - ALWAYS VISIBLE */}
      <div className="shrink-0 border-t bg-white p-3">
        <SidebarProfile
          isSidebarOpen={isSidebarOpen}
          role="superadmin"
        />
      </div>
    </div>
  );
}

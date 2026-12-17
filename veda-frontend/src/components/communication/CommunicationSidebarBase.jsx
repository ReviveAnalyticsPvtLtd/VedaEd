import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { FiMenu, FiSettings } from "react-icons/fi";
import { useEffect, useState } from "react";
import SidebarProfile from "../common/SidebarProfile";

/**
 * Shared sidebar base for Communication modules.
 * Role-specific menus/links are passed via props to avoid duplicating UI logic.
 */
export default function CommunicationSidebarBase({
  searchQuery = "",
  isSidebarOpen,
  setIsSidebarOpen,
  menuItems = [],
  settingsItems = [],
  profileRole = "admin",
  settingsActivePrefix = "",
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const [settingsOpen, setSettingsOpen] = useState(false);

  useEffect(() => {
    document.documentElement.style.setProperty(
      "--sidebar-width",
      isSidebarOpen ? "256px" : "56px"
    );
  }, [isSidebarOpen]);

  const filteredItems = menuItems.filter((item) =>
    (item.name || "").toLowerCase().includes((searchQuery || "").toLowerCase())
  );

  const isSettingsActive = settingsActivePrefix
    ? location.pathname.startsWith(settingsActivePrefix)
    : settingsItems.some((item) => location.pathname === item.path);

  return (
    <div
      className={`fixed top-16 left-0 h-[calc(100vh-64px)]
      bg-white border-r shadow-sm
      transition-all duration-300 z-30
      overflow-hidden flex flex-col
      ${isSidebarOpen ? "w-64" : "w-14"}`}
    >
      {/* TOGGLE */}
      <button
        type="button"
        onClick={() => setIsSidebarOpen(!isSidebarOpen)}
        className="absolute top-3 left-3 p-2 rounded-md hover:bg-gray-200 transition z-10"
      >
        <FiMenu size={20} />
      </button>

      {/* MENU */}
      <div className="flex-1 min-h-0 overflow-y-auto mt-14 px-3">
        <ul className="space-y-1">
          {filteredItems.map((item) => {
            const isActive = item.end
              ? location.pathname === item.path
              : location.pathname.startsWith(item.path);

            return (
              <NavLink
                key={item.path}
                to={item.path}
                end={item.end}
                className={`flex items-center h-10 rounded-lg transition-all
                  ${isSidebarOpen ? "px-3 gap-3" : "px-0 justify-center"}
                  ${
                    isActive
                      ? "bg-indigo-600 text-white font-bold"
                      : "hover:bg-blue-50 hover:text-blue-700"
                  }
                `}
              >
                <span className="flex w-6 justify-center shrink-0">{item.icon}</span>
                {isSidebarOpen && (
                  <span className="whitespace-nowrap">{item.name}</span>
                )}
              </NavLink>
            );
          })}
        </ul>
      </div>

      {/* SETTINGS + PROFILE */}
      <div className="shrink-0 border-t bg-white p-3">
        <button
          type="button"
          onClick={() => {
            if (!isSidebarOpen) {
              setIsSidebarOpen(true);
              setSettingsOpen(true);
            } else {
              setSettingsOpen(!settingsOpen);
            }
          }}
          className={`flex items-center w-full h-10 rounded-lg transition-all
            ${isSidebarOpen ? "px-3 gap-3" : "px-0 justify-center"}
            ${isSettingsActive ? "bg-indigo-600 text-white font-bold" : "hover:bg-blue-50 hover:text-blue-700"}`}
          title="Settings"
        >
          <span className="flex w-6 justify-center shrink-0">
            <FiSettings size={18} />
          </span>
          {isSidebarOpen && <span className="flex-1 text-left whitespace-nowrap">Settings</span>}
        </button>

        {settingsOpen && isSidebarOpen && (
          <div className="ml-9 mt-1 space-y-1">
            {settingsItems.map((item) => (
              <button
                key={item.path}
                type="button"
                onClick={() => {
                  navigate(item.path);
                  setSettingsOpen(false);
                }}
                className={`block w-full text-left rounded-md px-2 py-2 text-sm transition
                  ${
                    location.pathname === item.path
                      ? "bg-indigo-600 text-white font-bold"
                      : "text-gray-600 hover:bg-blue-50 hover:text-blue-700"
                  }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        )}

        <SidebarProfile isSidebarOpen={isSidebarOpen} role={profileRole} />
      </div>
    </div>
  );
}

import { NavLink, useLocation } from "react-router-dom";
import {
  FiHome,
  FiDollarSign,
  FiMenu,
  FiSettings,

} from "react-icons/fi";
import { useEffect, useState } from "react";
import SidebarProfile from "../../components/common/SidebarProfile";

export default function SuperAdminFeesSidebar({
  searchQuery = "",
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
      name: "Dashboard",
      path: "/superadmin/fees",
      icon: <FiHome size={18} />,
      isDashboard: true,
    },
    {
      name: "Collect Fees",
      path: "/superadmin/fees/collect",
      icon: <FiDollarSign size={18} />,
    },
    {
      name: "Fee Master",
      path: "/superadmin/fees/fee-master",
      icon: <FiDollarSign size={18} />,
    },
    {
      name: "Discounts",
      path: "/superadmin/fees/fee-discount",
      icon: <FiDollarSign size={18} />,
    },
  ];

  const filteredItems = menuItems.filter((item) =>
    item.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div
      className={`fixed top-16 left-0 h-[calc(100vh-64px)] bg-white border-r shadow-sm
      transition-all duration-300 z-30 overflow-hidden
      ${isSidebarOpen ? "w-64" : "w-14"}`}
    >
      {/* TOGGLE */}
      <button
        onClick={() => setIsSidebarOpen(!isSidebarOpen)}
        className="absolute top-3 left-3 p-2 rounded-md hover:bg-gray-200 transition"
      >
        <FiMenu size={20} />
      </button>

      {/* MENU */}
      <ul className="mt-14 space-y-1 px-3">
        {filteredItems.map((item) => {
          const isActive = item.isDashboard
            ? location.pathname === "/superadmin/fees" ||
              location.pathname.startsWith("/superadmin/fees/dashboard")
            : location.pathname.startsWith(item.path);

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
              <span className="flex w-6 justify-center">{item.icon}</span>
              {isSidebarOpen && (
                <span className="whitespace-nowrap">{item.name}</span>
              )}
            </NavLink>
          );
        })}
      </ul>

      {/* SETTINGS + ADMIN (REFERENCE SAME) */}
      <div className="absolute bottom-4 w-full px-2">
        <button
          onClick={() => setSettingsOpen(!settingsOpen)}
          className="flex items-center h-10 w-full rounded-lg px-2 gap-3
          text-gray-700 hover:bg-blue-50 hover:text-blue-700 transition-colors mt-4"
        >
          <span className="flex w-6 justify-center">
            <FiSettings size={18} />
          </span>
          {isSidebarOpen && <span>Settings</span>}
        </button>

        {settingsOpen && isSidebarOpen && (
          <div className="ml-10 mt-3 space-y-2 text-sm text-gray-700">
            <NavLink
              to="/superadmin/fees/settings/profile"
              className="hover:text-blue-600 block"
            >
              Profile Settings
            </NavLink>
            <NavLink
              to="/superadmin/fees/settings/account"
              className="hover:text-blue-600 block"
            >
              Account Settings
            </NavLink>
          </div>
        )}

        <SidebarProfile isSidebarOpen={isSidebarOpen} role="superadmin" />
      </div>
    </div>
  );
}
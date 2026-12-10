
import { NavLink, useLocation } from "react-router-dom";
import {
  FiUsers,
  FiClock,
  FiDollarSign,
  FiCheckSquare,
  FiSettings,
  FiMenu,

  FiHome,
  FiUserPlus,
  FiList,
} from "react-icons/fi";
import { useEffect, useState } from "react";
import SidebarProfile from "../components/common/SidebarProfile";

export default function HRSidebar({
  searchQuery = "",
  isSidebarOpen,
  setIsSidebarOpen,
}) {
  const location = useLocation();

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [talentOpen, setTalentOpen] = useState(true);

  useEffect(() => {
    document.documentElement.style.setProperty(
      "--sidebar-width",
      isSidebarOpen ? "256px" : "56px"
    );
  }, [isSidebarOpen]);

  const menuItems = [
    {
      name: "Dashboard",
      path: "/hr/dashboard",
      icon: <FiHome size={18} />,
      end: true,
    },

    {
      name: "Talent Acquisition",
      isSubmenu: true,
      isOpen: talentOpen,
      toggle: () => setTalentOpen(!talentOpen),
      icon: <FiUserPlus size={18} />,

      children: [
        {
          name: "Vacancy Setup",
          path: "/hr/talent-acquisition/vacancy",
          icon: <FiCheckSquare size={16} />,
        },
        {
          name: "Candidate Application",
          path: "/hr/talent-acquisition/apply",
          icon: <FiUserPlus size={16} />,
        },
        {
          name: "Application Pipeline",
          path: "/hr/talent-acquisition/pipeline",
          icon: <FiList size={16} />,
        },
      ],
    },

    {
      name: "Staff Directory",
      path: "/hr/staff-directory",
      icon: <FiUsers size={18} />,
      end: true,
    },

    {
      name: "Staff Attendance",
      path: "/hr/staff-attendance",
      icon: <FiClock size={18} />,
    },

    {
      name: "Payroll",
      path: "/hr/payroll",
      icon: <FiDollarSign size={18} />,
    },

    {
      name: "Approve Leave",
      path: "/hr/approve-leave",
      icon: <FiCheckSquare size={18} />,
    },

    {
      name: "Support Staff",
      path: "/hr/support-staff",
      icon: <FiUsers size={18} />,
    },
  ];

  const filteredItems = menuItems.filter((item) =>
    item.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div
      className={`fixed top-16 left-0 h-[calc(100vh-64px)]
      bg-white border-r shadow-sm
      transition-all duration-300 z-30
      ${isSidebarOpen ? "w-64" : "w-14"}
      flex flex-col`}
    >
      {/* TOGGLE BUTTON */}
      <button
        onClick={() => setIsSidebarOpen(!isSidebarOpen)}
        className="absolute top-3 left-3 p-2 rounded-md
        hover:bg-gray-200 transition z-40"
      >
        <FiMenu size={20} />
      </button>

      {/* ===== SCROLLABLE MENU AREA ===== */}
      <div className="flex-1 overflow-y-auto scrollbar-none mt-14 px-3 space-y-1">
        {filteredItems.map((item) => {
          /* ================= SUBMENU ================= */

          if (item.isSubmenu) {
            const isAnyChildActive = item.children.some((child) =>
              location.pathname.startsWith(child.path)
            );

            return (
              <div key={item.name} className="space-y-1">
                {/* PARENT MENU */}
                <button
                  onClick={item.toggle}
                  className={`flex items-center h-10 w-full rounded-lg
                  transition-all
                  ${
                    isSidebarOpen
                      ? "px-3 gap-3 justify-between"
                      : "px-0 justify-center"
                  }
                  ${
                    isAnyChildActive
                      ? "bg-indigo-600 text-blue font-medium"
                      : "hover:bg-black-50 hover:text-black-700"
                  }`}
                >
                  <div
                    className={`flex items-center ${
                      isSidebarOpen ? "gap-3" : "justify-center"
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
                  </div>

                  {isSidebarOpen && (
                    <span
                      className="text-[10px] text-gray-500 transition-transform duration-200"
                      style={{
                        display: "inline-block",
                        transform: item.isOpen
                          ? "rotate(180deg)"
                          : "rotate(0deg)",
                      }}
                    >
                      ▼
                    </span>
                  )}
                </button>

                {/* CHILDREN */}
                {item.isOpen && isSidebarOpen && (
                  <div className="ml-6 space-y-1">
                    {item.children.map((child) => {
                      const isChildActive =
                        location.pathname.startsWith(child.path);

                      return (
                        <NavLink
                          key={child.path}
                          to={child.path}
                          className={`flex items-center h-9 rounded-lg
                          transition-all px-3 gap-2 text-sm
                          ${
                            isChildActive
                              ? "bg-indigo-600 text-white font-medium"
                              : "hover:bg-blue-50 hover:text-blue-700"
                          }`}
                        >
                          <span className="flex w-4 justify-center">
                            {child.icon}
                          </span>

                          <span className="whitespace-nowrap">
                            {child.name}
                          </span>
                        </NavLink>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          }

          /* ================= NORMAL MENU ================= */

          const isActive = item.end
            ? location.pathname === item.path
            : location.pathname.startsWith(item.path);

          return (
            <NavLink
              key={item.path}
              to={item.path}
              end={item.end}
              className={`flex items-center h-10 rounded-lg
              transition-all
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
      </div>

      {/* ===== FIXED BOTTOM SECTION ===== */}
      <div className="px-2 pb-3 border-t">
        {/* SETTINGS */}
        <button
          onClick={() => setSettingsOpen(!settingsOpen)}
          className="flex items-center h-10 w-full rounded-lg
          px-2 gap-3 text-gray-700 hover:bg-blue-50 hover:text-blue-700
          transition-colors mt-2"
        >
          <span className="flex w-6 justify-center">
            <FiSettings size={18} />
          </span>

          {isSidebarOpen && <span>Settings</span>}
        </button>

        {/* SETTINGS SUBMENU */}
      {/* SETTINGS SUBMENU */}
{settingsOpen && isSidebarOpen && (
  <div className="ml-10 mt-2 space-y-2 text-sm text-gray-700">
    <NavLink
      to="admin-front/settings/profile"
      className={({ isActive }) =>
        `block transition-colors ${
          isActive
            ? "text-blue-600 font-medium"
            : "hover:text-blue-600"
        }`
      }
    >
      Profile Settings
    </NavLink>

    <NavLink
      to="/admin-front/settings/account"
      className={({ isActive }) =>
        `block transition-colors ${
          isActive
            ? "text-blue-600 font-medium"
            : "hover:text-blue-600"
        }`
      }
    >
      Account Settings
    </NavLink>
  </div>
)}
<SidebarProfile isSidebarOpen={isSidebarOpen} role="hr" />
      </div>
    </div>
  );
}


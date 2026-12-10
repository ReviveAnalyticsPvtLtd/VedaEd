import { NavLink, useLocation, useNavigate } from "react-router-dom";
import {
  FiFileText,
  FiMail,
  FiSend,
  FiMessageCircle,
  FiSettings,
  FiMenu,
  FiHome,
  FiChevronDown,
  FiChevronUp,
} from "react-icons/fi";
import { useEffect, useState } from "react";
import SidebarProfile from "../components/common/SidebarProfile";

export default function CommunicationStudentSidebar({
  searchQuery = "",
  isSidebarOpen,
  setIsSidebarOpen,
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

  const menuItems = [
    {
      name: "Dashboard",
      path: "/student/communication/dashboard",
      icon: <FiHome size={18} />,
    },
    {
      name: "Logs",
      path: "/student/communication/logs",
      icon: <FiFileText size={18} />,
      end: true,
    },
    {
      name: "Notices",
      path: "/student/communication/notices",
      icon: <FiMail size={18} />,
    },
    {
      name: "Messages",
      path: "/student/communication/messages",
      icon: <FiSend size={18} />,
    },
    {
      name: "Complaints",
      path: "/student/communication/complaints",
      icon: <FiMessageCircle size={18} />,
    },
  ];

  const filteredItems = menuItems.filter((item) =>
    item.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const handleProfileSettings = () => {
    navigate("/student/settings/profile");
    setSettingsOpen(false);
  };

  const handleAccountSettings = () => {
    navigate("/student/settings/account");
    setSettingsOpen(false);
  };

  return (
    <div
      className={`fixed top-16 left-0 h-[calc(100vh-64px)]
      bg-white border-r shadow-sm
      transition-all duration-300 z-30
      overflow-hidden flex flex-col
      ${isSidebarOpen ? "w-64" : "w-14"}`}
    >
      {/* ================= TOGGLE ================= */}
      <button
        type="button"
        onClick={() => setIsSidebarOpen(!isSidebarOpen)}
        className="absolute top-3 left-3 p-2 rounded-md hover:bg-gray-200 transition"
      >
        <FiMenu size={20} />
      </button>

      {/* ================= MENU ================= */}
      <div className="flex-1 overflow-y-auto mt-14 px-3">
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

      {/* ================= BOTTOM SECTION ================= */}
      <div className="shrink-0 border-t bg-white p-3">
        {/* ================= SETTINGS ================= */}
        {isSidebarOpen ? (
          <div className="mb-2">
            <button
              type="button"
              onClick={() => setSettingsOpen(!settingsOpen)}
              className="w-full flex items-center h-10 px-3 gap-3
              rounded-lg hover:bg-blue-50 hover:text-blue-700 transition"
            >
              <span className="flex w-6 justify-center">
                <FiSettings size={18} />
              </span>

              <span className="flex-1 text-left text-sm">
                Settings
              </span>

              
            </button>

            {settingsOpen && (
              <div className="mt-1 ml-9 space-y-1">
                <button
                  type="button"
                  onClick={handleProfileSettings}
                  className="w-full text-left px-3 py-2 text-sm
                  rounded-md hover:bg-blue-50 hover:text-blue-700"
                >
                  Profile Settings
                </button>

                <button
                  type="button"
                  onClick={handleAccountSettings}
                  className="w-full text-left px-3 py-2 text-sm
                  rounded-md hover:bg-blue-50 hover:text-blue-700"
                >
                  Account Settings
                </button>
              </div>
            )}
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setSettingsOpen(!settingsOpen)}
            className="w-full flex justify-center py-2 rounded-lg
            hover:bg-blue-50 hover:text-blue-700 transition"
            title="Settings"
          >
            <FiSettings size={18} />
          </button>
        )}

        <SidebarProfile isSidebarOpen={isSidebarOpen} role="student" />
      </div>
    </div>
  );
}
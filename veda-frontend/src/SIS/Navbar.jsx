import { FiBell, FiSettings, FiHome, FiLogOut } from "react-icons/fi";
import { useNavigate, useLocation } from "react-router-dom";
import { useEffect, useState } from "react";
import { clearAuthSession } from "../utils/authSession";
import { getAuthRole } from "../utils/authStorage";
import { useTheme } from "../context/ThemeContext";
import { resolveSchoolLogoUrl } from "../Setup-Module/utils/schoolLogoUrl";

export default function Navbar({ searchQuery, setSearchQuery }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [role, setRole] = useState(null);
  const [notifOpen, setNotifOpen] = useState(false);
  const { schoolLogo, schoolName } = useTheme();
  const logoUrl = resolveSchoolLogoUrl(schoolLogo);
  const [logoError, setLogoError] = useState(false);

  useEffect(() => {
    setLogoError(false);
  }, [logoUrl]);

  useEffect(() => {
    setRole(getAuthRole());
  }, []);

  const handleHome = () => {
    const r = getAuthRole();
    if (!r) { navigate("/"); return; }
    if (r === "superadmin") navigate("/superadmin-front/dashboard");
    else if (r === "admin")   navigate("/admin-front");
    else if (r === "staff" || r === "teacher")   navigate("/staff-front");
    else if (r === "student") navigate("/student-front");
    else if (r === "parent")  navigate("/parent-front");
    else navigate("/");
  };

  const handleLogout = async () => {
    await clearAuthSession();
    navigate("/");
  };

  const isSettingsActive = (() => {
    const p = location.pathname || "";
    if (role === "superadmin") return p.startsWith("/superadmin/settings");
    if (role === "admin") return p.startsWith("/admin-front/settings");
    if (role === "teacher" || role === "staff") return p.startsWith("/teacher/settings");
    if (role === "parent") return p.startsWith("/parent/settings");
    if (role === "student") return p.startsWith("/student/settings");
    return false;
  })();

  return (
    <div className="fixed top-0 left-0 right-0 h-16 bg-white border-b shadow-sm z-50 flex items-center px-4">

      {/* LEFT LOGO */}
      <div className="flex items-center pl-6 w-64 select-none">
        {logoUrl && !logoError ? (
          <img
            src={logoUrl}
            alt={schoolName || "School logo"}
            className="h-10 w-auto max-w-[180px] object-contain"
            onError={() => setLogoError(true)}
          />
        ) : (
          <>
            <img
              src={`${process.env.PUBLIC_URL}/VedaSchool-Light-theme.svg`}
              alt="VedaSchool"
              className="h-8 w-auto block dark:hidden"
            />
            <img
              src={`${process.env.PUBLIC_URL}/VedaSchool-dark-theme.svg`}
              alt="VedaSchool"
              className="h-8 w-auto hidden dark:block"
            />
          </>
        )}
      </div>

      {/* SEARCH */}
      {setSearchQuery && (
        <div className="flex-1">
          <input
            type="text"
            placeholder="Search"
            value={searchQuery || ""}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-[55%] h-11 bg-gray-100 border rounded-xl px-4"
          />
        </div>
      )}

      {/* RIGHT */}
      <div className="flex items-center gap-3 pr-6">
        {role && (
          <span className="text-sm px-3 py-1 rounded-full bg-indigo-100 text-[#1f2937] font-medium">
            {role.toUpperCase()}
          </span>
        )}

        {/* Bell */}
        <button
          type="button"
          title="Notifications"
          onClick={() => setNotifOpen((v) => !v)}
          className={`p-2.5 rounded-xl transition ${
            notifOpen
              ? "bg-indigo-600 text-white"
              : "bg-gray-100 text-gray-700 hover:bg-blue-50 hover:text-blue-700"
          }`}
        >
          <FiBell className="w-5 h-5" />
        </button>

        {/* HOME (between settings & logout) */}
        <button
          onClick={handleHome}
          title="Home"
          className="p-2.5 bg-blue-50 rounded-xl hover:bg-blue-100"
        >
          <FiHome className="w-5 h-5 text-blue-600" />
        </button>

        {/* Settings */}
        <button
          onClick={() => {
            if (role === "superadmin") navigate("/superadmin/settings");
            else if (role === "admin") navigate("/admin-front/settings/profile");
            else if (role === "teacher" || role === "staff") navigate("/staff-front");
            else if (role === "parent") navigate("/parent/settings/profile");
            else if (role === "student") navigate("/student/settings/profile");
          }}
          title="Settings"
          className={`p-2.5 rounded-xl transition ${
            isSettingsActive
              ? "bg-indigo-600 text-white"
              : "bg-gray-100 text-gray-700 hover:bg-blue-50 hover:text-blue-700"
          }`}
        >
          <FiSettings className="w-5 h-5" />
        </button>

        {/* Logout */}
        {role && (
          <button
            onClick={handleLogout}
            title="Logout"
            className="p-2.5 bg-red-50 text-red-600 rounded-xl transition hover:bg-red-100 active:bg-red-600 active:text-white"
          >
            <FiLogOut className="w-5 h-5" />
          </button>
        )}
      </div>
    </div>
  );
}

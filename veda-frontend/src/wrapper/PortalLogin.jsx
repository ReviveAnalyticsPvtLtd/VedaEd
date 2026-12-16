import { Link, useNavigate } from "react-router-dom";
import { useEffect, useRef, useState } from "react";
import axios from "axios";
import {
  FiArrowRight,
  FiCheckCircle,
  FiChevronDown,
  FiExternalLink,
  FiEye,
  FiEyeOff,
  FiGlobe,
  FiKey,
  FiShield,
  FiUserPlus,
} from "react-icons/fi";

import config from "../config";
import { getSetupProgress } from "../services/setupWizardAPI";
import {
  consumeAuthFlashMessage,
  ensureTabOwnership,
  setAuthSession,
} from "../utils/authStorage";

const ROLE_PLACEHOLDER = {
  superadmin: "Enter Super Admin email or username",
  admin: "Enter Admin email or username",
  teacher: "Enter Teacher email or username",
  staff: "Enter Accountant email or username",
  receptionist: "Enter Receptionist email or username",
  admission: "Enter Librarian email or username",
  student: "Enter Student email or username",
  parent: "Enter Parent email or username",
  default: "Enter your email or username",
};

const ROLE_REDIRECT_PATHS = {
  superadmin: "/superadmin-front/dashboard",
  admin: "/admin-front",
  teacher: "/staff-front",
  parent: "/parent-front",
  staff: "/staff-front",
  student: "/student-front",
  hr: "/hr",
  receptionist: "/receptionist",
  admission: "/admission",
  transport: "/admin/transport",
};

/**
 * Shared portal login layout and authentication flow.
 * Each login route supplies its own fixed role list and portal copy so
 * Admin/Staff and Student/Parent experiences remain strictly separated.
 */
export default function PortalLogin({
  heading,
  subtitle,
  brandDescription,
  brandHighlights,
  roleOptions,
  showCreateAndFrontLinks = false,
  switchPrompt,
  switchLinkText,
  switchTo,
}) {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [selectedRole, setSelectedRole] = useState(null);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const dropdownRef = useRef(null);

  const filteredRoles = roleOptions.filter((r) =>
    r.label.toLowerCase().includes(search.toLowerCase())
  );

  const selectedRoleObj = roleOptions.find((r) => r.key === selectedRole);

  const emailPlaceholder = selectedRole
    ? ROLE_PLACEHOLDER[selectedRole] ?? ROLE_PLACEHOLDER.default
    : ROLE_PLACEHOLDER.default;

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setDropdownOpen(false);
        setSearch("");
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        setDropdownOpen(false);
        setSearch("");
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  useEffect(() => {
    const flashMessage = consumeAuthFlashMessage();
    if (flashMessage) {
      setError(flashMessage);
    }
  }, []);

  const handleRoleSelect = (key) => {
    setSelectedRole(key);
    setDropdownOpen(false);
    setSearch("");
    setError("");
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setError("");

    if (!selectedRole || !String(selectedRole).trim()) {
      setError("Please select your role before logging in.");
      return;
    }

    setLoading(true);

    try {
      const body = { email, password, role: selectedRole };

      const response = await axios.post(`${config.API_BASE_URL}/auth/login`, body);

      const { role, schoolEntitlements } = response.data;

      // Per-tab storage: this login never touches another tab's identity.
      setAuthSession(response.data);

      const ownsSession = await ensureTabOwnership();
      if (!ownsSession) {
        setError("This tab could not verify its session. Please sign in again.");
        return;
      }

      if (schoolEntitlements && typeof schoolEntitlements === "object") {
        localStorage.setItem("schoolEntitlements", JSON.stringify(schoolEntitlements));
      } else {
        localStorage.removeItem("schoolEntitlements");
      }
      window.dispatchEvent(new Event("auth-session-updated"));

      if (role === "superadmin") {
        try {
          const setupRes = await getSetupProgress();
          if (setupRes?.data?.setupStatus !== "completed") {
            navigate("/setup/start");
            return;
          }
        } catch (err) {
          // If setup status cannot be verified, continue to the normal redirect.
          console.error("Failed to check setup status on login:", err);
        }
      }

      navigate(ROLE_REDIRECT_PATHS[role] || "/");
    } catch (err) {
      console.error(err);
      setError(err.response?.data?.message || "Login failed. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-2 overflow-x-hidden bg-gray-50">
      {/* ================= LEFT BRAND ================= */}
      <div
        className="hidden lg:flex flex-col justify-center px-12 xl:px-16
                   bg-gradient-to-br from-indigo-700 via-blue-600 to-purple-700
                   text-white"
      >
        <img
          src={`${process.env.PUBLIC_URL}/VedaSchool-dark-theme.svg`}
          alt="VedaSchool logo"
          className="mb-6 w-[400px] max-w-full"
        />
        <h1 className="text-4xl font-extrabold mb-4">VedaSchool</h1>

        <p className="text-lg text-indigo-100 mb-8 max-w-md">{brandDescription}</p>

        <div className="space-y-4 text-indigo-100">
          {brandHighlights.map((text) => (
            <div key={text} className="flex items-center gap-3">
              <FiCheckCircle className="text-xl text-white flex-shrink-0" />
              <span>{text}</span>
            </div>
          ))}
        </div>

        <div className="mt-12 text-sm text-indigo-200">
          © {new Date().getFullYear()} VedaSchool
        </div>

        <Link
          to="/vendor"
          className="mt-7 inline-flex w-fit items-center gap-2 text-base font-semibold text-white underline underline-offset-4 transition-opacity duration-150 hover:text-indigo-100"
        >
          VedaAdmin
          <FiExternalLink className="text-[14px]" aria-hidden="true" />
        </Link>
      </div>

      {/* ================= RIGHT LOGIN ================= */}
      <div className="flex flex-col items-center justify-center bg-gray-50 px-4 py-8 sm:p-6 lg:p-8">
        <div className="lg:hidden w-full max-w-md mb-4 rounded-xl bg-gradient-to-r from-indigo-700 via-blue-600 to-purple-700 px-5 py-3.5 text-white shadow-md flex items-center justify-center">
          <span className="text-lg font-extrabold tracking-tight">VedaSchool</span>
        </div>

        <form
          onSubmit={handleLogin}
          className="w-full max-w-md bg-white rounded-2xl shadow-xl p-6 sm:p-8"
        >
          {/* HEADER */}
          <div className="mb-6 text-center">
            <h2 className="text-2xl sm:text-3xl font-extrabold text-indigo-700">
              {heading}
            </h2>
            <p className="text-sm text-gray-500 mt-1">{subtitle}</p>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-4 text-sm text-red-600 bg-red-50 p-3 rounded-lg border border-red-200"
            >
              {error}
            </div>
          )}

          {/* INPUTS */}
          <div className="space-y-4">
            <div>
              <label
                htmlFor="login-email"
                className="block text-sm font-medium text-gray-700 mb-1"
              >
                Email or Username
              </label>
              <input
                id="login-email"
                type="text"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={emailPlaceholder}
                className="w-full rounded-lg border border-gray-300 px-3 py-2
                           placeholder-gray-400
                           focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500 outline-none transition"
              />
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-sm font-medium text-gray-700 mb-1"
              >
                Password
              </label>
              <div className="relative">
                <input
                  id="login-password"
                  type={showPassword ? "text" : "password"}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 pr-10
                             placeholder-gray-400
                             focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500 outline-none transition"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 transition"
                >
                  {showPassword ? <FiEyeOff /> : <FiEye />}
                </button>
              </div>
            </div>

            {/* ---- ROLE SEARCHABLE DROPDOWN ---- */}
            <div ref={dropdownRef} className="relative">
              <label
                htmlFor="login-role-trigger"
                className="block text-sm font-medium text-gray-700 mb-1"
              >
                Role
              </label>
              <button
                id="login-role-trigger"
                type="button"
                aria-haspopup="listbox"
                aria-expanded={dropdownOpen}
                onClick={() => setDropdownOpen((o) => !o)}
                className={`w-full flex items-center justify-between rounded-lg border px-3 py-2
                            text-left transition outline-none
                            ${
                              dropdownOpen
                                ? "border-indigo-500 ring-2 ring-indigo-500"
                                : "border-gray-300 hover:border-indigo-300"
                            }`}
              >
                <span className="flex items-center gap-2 truncate">
                  {selectedRoleObj ? (
                    <>
                      <selectedRoleObj.icon className="text-indigo-600 flex-shrink-0" />
                      <span className="text-gray-800">{selectedRoleObj.label}</span>
                    </>
                  ) : (
                    <>
                      <FiShield className="text-gray-400 flex-shrink-0" />
                      <span className="text-gray-400">Select your role</span>
                    </>
                  )}
                </span>
                <FiChevronDown
                  className={`text-gray-400 transition-transform flex-shrink-0 ${
                    dropdownOpen ? "rotate-180" : ""
                  }`}
                />
              </button>

              {dropdownOpen && (
                <div className="absolute z-20 mt-1.5 w-full bg-white border border-gray-200 rounded-lg shadow-lg overflow-hidden">
                  <div className="p-2 border-b border-gray-100">
                    <input
                      autoFocus
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Search role…"
                      aria-label="Search role"
                      className="w-full text-sm rounded-md border border-gray-200 px-2.5 py-1.5
                                 placeholder-gray-400 outline-none focus:border-indigo-400 focus:ring-1 focus:ring-indigo-400 transition"
                    />
                  </div>
                  <ul role="listbox" className="max-h-56 overflow-y-auto py-1">
                    {filteredRoles.length === 0 && (
                      <li className="px-3 py-2 text-sm text-gray-400">No roles found</li>
                    )}
                    {filteredRoles.map(({ key, label, icon: Icon }) => {
                      const isActive = selectedRole === key;
                      return (
                        <li key={key} role="option" aria-selected={isActive}>
                          <button
                            type="button"
                            onClick={() => handleRoleSelect(key)}
                            className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm text-left transition
                                        ${
                                          isActive
                                            ? "bg-indigo-50 text-indigo-700 font-medium"
                                            : "text-gray-700 hover:bg-gray-50"
                                        }`}
                          >
                            <Icon
                              className={isActive ? "text-indigo-600" : "text-gray-400"}
                            />
                            {label}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </div>
          </div>

          {/* LOGIN BUTTON */}
          <button
            type="submit"
            disabled={loading}
            className="mt-7 w-full flex items-center justify-center gap-2
                       bg-indigo-600 hover:bg-indigo-700
                       text-white py-2.5 rounded-lg font-semibold
                       transition disabled:opacity-70"
          >
            {loading ? "Signing in..." : "Login"}
            {!loading && <FiArrowRight />}
          </button>

          {/* ---- FOOTER LINKS ---- */}
          <div className="mt-4 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1.5 text-xs">
            <button
              type="button"
              onClick={() => navigate("/forgot-password")}
              className="flex items-center gap-1 text-indigo-600 hover:underline flex-shrink-0"
            >
              <FiKey className="text-sm" />
              Forgot Password?
            </button>

            {showCreateAndFrontLinks && (
              <>
                <span className="text-gray-300" aria-hidden="true">
                  |
                </span>
                <button
                  type="button"
                  onClick={() => navigate("/")}
                  className="flex items-center gap-1 text-indigo-600 hover:underline flex-shrink-0"
                >
                  <FiGlobe className="text-sm" />
                  Front Site
                </button>
                <span className="text-gray-300" aria-hidden="true">
                  |
                </span>
                <button
                  type="button"
                  onClick={() => navigate("/onboarding/step-1")}
                  className="flex items-center gap-1 text-indigo-600 hover:underline flex-shrink-0"
                >
                  <FiUserPlus className="text-sm" />
                  Create School Account
                </button>
              </>
            )}
          </div>

          {/* ---- PORTAL NAVIGATION LINK ---- */}
          <div className="mt-6 pt-5 border-t border-gray-100 text-center text-xs sm:text-sm text-gray-600">
            <span>{switchPrompt} </span>
            <Link
              to={switchTo}
              className="font-semibold text-indigo-600 hover:text-indigo-700 hover:underline"
            >
              {switchLinkText}
            </Link>
          </div>
        </form>
      </div>
    </div>
  );
}

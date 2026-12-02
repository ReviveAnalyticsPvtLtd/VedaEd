import React from "react";
import { useNavigate } from "react-router-dom";
import { FiShieldOff, FiArrowLeft } from "react-icons/fi";

export default function Unauthorized() {
  const navigate = useNavigate();
  const role = String(localStorage.getItem("role") || "").toLowerCase();

  const homePath =
    role === "superadmin"
      ? "/superadmin-front/dashboard"
      : role === "admin"
      ? "/admin-front"
      : role === "teacher"
      ? "/staff-front"
      : role === "student"
      ? "/student-front"
      : role === "parent"
      ? "/parent-front"
      : "/";

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-white rounded-2xl shadow-lg border border-gray-200 p-8 text-center">
        <div className="mx-auto w-16 h-16 rounded-full bg-red-50 flex items-center justify-center mb-5 text-red-600">
          <FiShieldOff size={30} />
        </div>
        <h1 className="text-2xl font-bold text-gray-900 mb-2">Access Restricted</h1>
        <p className="text-sm text-gray-600 mb-6">
          This module or action is not enabled for your school or role. Contact your school administrator if you believe this is an error.
        </p>
        <button
          onClick={() => navigate(homePath, { replace: true })}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition"
        >
          <FiArrowLeft />
          <span>Return to Dashboard</span>
        </button>
      </div>
    </div>
  );
}

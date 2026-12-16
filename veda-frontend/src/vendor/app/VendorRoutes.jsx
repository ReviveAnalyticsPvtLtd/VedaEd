import React, { useEffect } from "react";
import { Route, Routes, useNavigate } from "react-router-dom";
import VendorLayout from "./VendorLayout";
import OverviewPage from "../features/overview/OverviewPage";
import SchoolsPage from "../features/schools/SchoolsPage";
import SchoolDetailsPage from "../features/schools/SchoolDetailsPage";
import UsageAnalyticsPage from "../features/usage/UsageAnalyticsPage";
import AuditLogsPage from "../features/audit/AuditLogsPage";
import PlannedPage from "../features/planned/PlannedPage";
import AccountSettingsPage from "../features/account/AccountSettingsPage";
import SignOutPage from "../features/account/SignOutPage";

function RedirectToOverview() {
  const navigate = useNavigate();
  useEffect(() => { navigate('/vendor/overview', { replace: true }); }, [navigate]);
  return null;
}

export default function VendorRoutes() {
  return (
    <Routes>
      <Route element={<VendorLayout />}>
        <Route index element={<RedirectToOverview />} />
        <Route path="overview" element={<OverviewPage />} />
        <Route path="schools" element={<SchoolsPage />} />
        <Route path="schools/:schoolId" element={<SchoolDetailsPage />} />
        <Route path="usage" element={<UsageAnalyticsPage />} />
        <Route path="audit-logs" element={<AuditLogsPage />} />
        <Route path="settings" element={<AccountSettingsPage />} />
        <Route path="sign-out" element={<SignOutPage />} />
        <Route path="planned/:name" element={<PlannedPage />} />
      </Route>
      <Route path="*" element={<RedirectToOverview />} />
    </Routes>
  );
}

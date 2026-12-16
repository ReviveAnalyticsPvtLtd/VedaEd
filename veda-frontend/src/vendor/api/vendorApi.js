import config from "../../config";
import { OVERVIEW_META, OVERVIEW_KPIS, REGISTRATION_TREND, ENGAGEMENT_TREND, ONBOARDING_STATUS, ROLE_ENGAGEMENT, NEEDS_ATTENTION, RECENT_SCHOOLS } from "../features/overview/data/mockOverview";
import { SCHOOLS, getSchoolDetail } from "../features/schools/data/mockSchools";
import { USAGE_META, USAGE_SUMMARY, MODULE_USAGE, SCHOOL_USAGE, LOGIN_ACTIVITY } from "../features/usage/data/mockUsage";
import { AUDIT_LOGS } from "../features/audit/data/mockAuditLogs";

const USE_MOCK = String(process.env.REACT_APP_VENDOR_USE_MOCK || "").toLowerCase() === "true";
const BASE = `${config.API_BASE_URL}/vendor`;

const delay = (ms = 150) => new Promise((r) => setTimeout(r, ms));

async function getJson(path, params = {}) {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v === undefined || v === null || v === "") return;
    qs.set(k, String(v));
  });
  const url = `${BASE}${path}${qs.toString() ? `?${qs.toString()}` : ""}`;
  const res = await fetch(url, { method: "GET", headers: { "Accept": "application/json" } });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json?.success === false) {
    const err = new Error(json?.message || `Request failed (${res.status})`);
    err.status = res.status;
    err.payload = json;
    throw err;
  }
  return json.data;
}

export async function fetchOverview(params = {}) {
  if (USE_MOCK) {
    await delay();
    return { meta: OVERVIEW_META, kpis: OVERVIEW_KPIS, registrationTrend: REGISTRATION_TREND, engagementTrend: ENGAGEMENT_TREND, onboardingStatus: ONBOARDING_STATUS, roleEngagement: ROLE_ENGAGEMENT, needsAttention: NEEDS_ATTENTION, recentSchools: RECENT_SCHOOLS };
  }
  return getJson("/overview", params);
}

export async function fetchSchools(params = {}) {
  if (USE_MOCK) {
    await delay();
    return { items: SCHOOLS, total: SCHOOLS.length };
  }
  return getJson("/schools", params);
}

export async function fetchSchoolDetail(id) {
  if (USE_MOCK) {
    await delay();
    const school = SCHOOLS.find((s) => s.id === id) || null;
    return { school, detail: school ? getSchoolDetail(id) : null };
  }
  return getJson(`/schools/${encodeURIComponent(id)}`);
}

export async function fetchUsage(params = {}) {
  if (USE_MOCK) {
    await delay();
    return { meta: USAGE_META, summary: USAGE_SUMMARY, moduleUsage: MODULE_USAGE, schoolUsage: SCHOOL_USAGE, loginActivity: LOGIN_ACTIVITY };
  }
  return getJson("/usage", params);
}

export async function fetchAuditLogs(params = {}) {
  if (USE_MOCK) {
    await delay();
    return { items: AUDIT_LOGS, total: AUDIT_LOGS.length };
  }
  return getJson("/audit-logs", params);
}

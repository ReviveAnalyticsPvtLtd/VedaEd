export const OVERVIEW_META = {
  asOf: "2026-12-14",
  coverageStart: "2026-11-01",
  coverageEnd: "2026-12-14",
  defaultFrom: "2026-11-15",
  defaultTo: "2026-12-14",
  isDemo: true,
};

export const OVERVIEW_KPIS = {
  totalSchools: { value: 124, context: "12 new in period" },
  onboardingCompletion: { value: "68.5%", context: "85 of 124 schools" },
  activeUsers: { value: 1842, context: "41.2% of enabled users" },
};

export const REGISTRATION_TREND = [
  { label: "Week 1", schools: 8, users: 120 },
  { label: "Week 2", schools: 14, users: 210 },
  { label: "Week 3", schools: 11, users: 180 },
  { label: "Week 4", schools: 19, users: 340 },
  { label: "Week 5", schools: 16, users: 260 },
  { label: "Week 6", schools: 22, users: 410 },
];

export const ENGAGEMENT_TREND = [
  { label: "Week 1", activeUsers: 920 },
  { label: "Week 2", activeUsers: 1180 },
  { label: "Week 3", activeUsers: 1040 },
  { label: "Week 4", activeUsers: 1510 },
  { label: "Week 5", activeUsers: 1390 },
  { label: "Week 6", activeUsers: 1842 },
];

export const ONBOARDING_STATUS = [
  { name: "Completed", value: 85, color: "#15803d" },
  { name: "In progress", value: 27, color: "#b45309" },
  { name: "Not started", value: 12, color: "#a1a1aa" },
];

export const ROLE_ENGAGEMENT = [
  { role: "Student", engagement: 46, label: "46%" },
  { role: "Teacher", engagement: 62, label: "62%" },
  { role: "Parent", engagement: 31, label: "31%" },
  { role: "School Admin", engagement: 74, label: "74%" },
  { role: "Other Staff", engagement: 38, label: "38%" },
];

export const NEEDS_ATTENTION = [
  { label: "Schools with incomplete onboarding", count: 39, tone: "warn" },
  { label: "Schools without activity", count: 18, tone: "muted" },
  { label: "Schools with low engagement (below 40%)", count: 23, tone: "warn" },
];

export const RECENT_SCHOOLS = [
  { id: "SCH-124", name: "Horizon Public School 6", registeredOn: "2026-12-12", setupProgress: "6 of 8 steps", status: "Active" },
  { id: "SCH-123", name: "Lotus Public School 5", registeredOn: "2026-12-10", setupProgress: "Completed", status: "Active" },
  { id: "SCH-122", name: "Sapphire Academy 5", registeredOn: "2026-12-07", setupProgress: "3 of 8 steps", status: "Active" },
  { id: "SCH-121", name: "Crescent International School 5", registeredOn: "2026-12-03", setupProgress: "Not started", status: "Inactive" },
  { id: "SCH-120", name: "Valley Public School 5", registeredOn: "2026-11-29", setupProgress: "Completed", status: "Active" },
];

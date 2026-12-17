export const SCHOOLS = [
  { id: "SCH-001", name: "Greenwood Public School", location: "Bhopal, India", registeredOn: "2026-11-20", status: "Active", onboardingStatus: "Completed", setupProgress: "8 of 8 steps", usersCount: 52, lastActivity: "2026-12-14", schoolType: "K-12", board: "CBSE (demo)", principal: "R. Sharma", email: "admin@greenwood.demo", phone: "+91 90000 00001" },
  { id: "SCH-002", name: "Riverdale International School", location: "Indore, India", registeredOn: "2026-11-22", status: "Active", onboardingStatus: "In progress", setupProgress: "6 of 8 steps", usersCount: 41, lastActivity: "2026-12-13", schoolType: "K-12", board: "ICSE (demo)", principal: "A. Verma", email: "admin@riverdale.demo", phone: "+91 90000 00002" },
  { id: "SCH-003", name: "Sunrise Academy", location: "Pune, India", registeredOn: "2026-11-25", status: "Active", onboardingStatus: "In progress", setupProgress: "3 of 8 steps", usersCount: 28, lastActivity: "2026-12-10", schoolType: "K-12", board: "CBSE (demo)", principal: "S. Iyer", email: "admin@sunrise.demo", phone: "+91 90000 00003" },
  { id: "SCH-004", name: "Maple Wood School", location: "Delhi, India", registeredOn: "2026-11-28", status: "Inactive", onboardingStatus: "Not started", setupProgress: "Not started", usersCount: 9, lastActivity: null, schoolType: "K-12", board: "CBSE (demo)", principal: "P. Nair", email: "admin@maplewood.demo", phone: "+91 90000 00004" },
  { id: "SCH-005", name: "Silver Oak School", location: "Jaipur, India", registeredOn: "2026-12-01", status: "Active", onboardingStatus: "Completed", setupProgress: "8 of 8 steps", usersCount: 64, lastActivity: "2026-12-14", schoolType: "K-12", board: "State Board (demo)", principal: "M. Khan", email: "admin@silveroak.demo", phone: "+91 90000 00005" },
  { id: "SCH-006", name: "Horizon Public School", location: "Nagpur, India", registeredOn: "2026-12-03", status: "Active", onboardingStatus: "Completed", setupProgress: "8 of 8 steps", usersCount: 73, lastActivity: "2026-12-12", schoolType: "K-12", board: "CBSE (demo)", principal: "D. Joshi", email: "admin@horizon.demo", phone: "+91 90000 00006" },
  { id: "SCH-007", name: "Lotus Academy", location: "Bhopal, India", registeredOn: "2026-12-05", status: "Active", onboardingStatus: "In progress", setupProgress: "7 of 8 steps", usersCount: 35, lastActivity: "2026-12-11", schoolType: "K-12", board: "CBSE (demo)", principal: "K. Rao", email: "admin@lotus.demo", phone: "+91 90000 00007" },
  { id: "SCH-008", name: "Cedar Valley School", location: "Indore, India", registeredOn: "2026-12-06", status: "Active", onboardingStatus: "Completed", setupProgress: "8 of 8 steps", usersCount: 58, lastActivity: "2026-12-14", schoolType: "K-12", board: "ICSE (demo)", principal: "N. Gupta", email: "admin@cedar.demo", phone: "+91 90000 00008" },
  { id: "SCH-009", name: "Springfield School", location: "Pune, India", registeredOn: "2026-12-07", status: "Active", onboardingStatus: "In progress", setupProgress: "5 of 8 steps", usersCount: 22, lastActivity: "2026-12-09", schoolType: "K-12", board: "CBSE (demo)", principal: "L. Das", email: "admin@springfield.demo", phone: "+91 90000 00009" },
  { id: "SCH-010", name: "Bluebell Academy", location: "Delhi, India", registeredOn: "2026-12-08", status: "Inactive", onboardingStatus: "Not started", setupProgress: "Not started", usersCount: 0, lastActivity: null, schoolType: "K-12", board: "CBSE (demo)", principal: "T. Singh", email: "admin@bluebell.demo", phone: "+91 90000 00010" },
  { id: "SCH-011", name: "Pinecrest School", location: "Jaipur, India", registeredOn: "2026-12-09", status: "Active", onboardingStatus: "Completed", setupProgress: "8 of 8 steps", usersCount: 47, lastActivity: "2026-12-13", schoolType: "K-12", board: "CBSE (demo)", principal: "V. Mehta", email: "admin@pinecrest.demo", phone: "+91 90000 00011" },
  { id: "SCH-012", name: "Oakridge School", location: "Nagpur, India", registeredOn: "2026-12-10", status: "Active", onboardingStatus: "In progress", setupProgress: "4 of 8 steps", usersCount: 31, lastActivity: "2026-12-08", schoolType: "K-12", board: "State Board (demo)", principal: "S. Kulkarni", email: "admin@oakridge.demo", phone: "+91 90000 00012" },
];

export const SCHOOL_DETAILS = {
  "SCH-001": {
    administrators: [
      { name: "R. Sharma", role: "School Super Admin", status: "Enabled" },
      { name: "A. Patel", role: "School Admin", status: "Enabled" },
    ],
    accountCounts: [
      { role: "Students", count: 420 },
      { role: "Teachers", count: 38 },
      { role: "Parents", count: 390 },
      { role: "School Super Admin", count: 1 },
      { role: "School Admin", count: 2 },
      { role: "Other Staff", count: 11 },
    ],
    onboardingSteps: [
      { step: "School profile", status: "Completed" },
      { step: "Academic board", status: "Completed" },
      { step: "Academic session", status: "Completed" },
      { step: "Grades & sections", status: "Completed" },
      { step: "Subjects", status: "Completed" },
      { step: "Roles & permissions", status: "Completed" },
      { step: "Module selection", status: "Completed" },
      { step: "Launch", status: "Completed" },
    ],
    modules: [
      { name: "SIS", enabled: true }, { name: "LMS", enabled: true }, { name: "Attendance", enabled: true },
      { name: "Examination & Gradebook", enabled: true }, { name: "Fees", enabled: true }, { name: "Communication", enabled: true },
      { name: "Transport", enabled: false }, { name: "Library", enabled: false }, { name: "Hostel", enabled: false },
    ],
    activity: { lastActivity: "2026-12-14", activeUsers30d: 186, successfulLogins30d: 942 },
  },
};
export function getSchoolDetail(id) {
  if (SCHOOL_DETAILS[id]) return SCHOOL_DETAILS[id];
  return {
    administrators: [{ name: "School Administrator", role: "School Super Admin", status: "Enabled" }],
    accountCounts: [
      { role: "Students", count: 120 }, { role: "Teachers", count: 12 }, { role: "Parents", count: 110 },
      { role: "School Super Admin", count: 1 }, { role: "School Admin", count: 1 }, { role: "Other Staff", count: 4 },
    ],
    onboardingSteps: ["School profile","Academic board","Academic session","Grades & sections","Subjects","Roles & permissions","Module selection","Launch"].map((step, i) => ({ step, status: i < 5 ? "Completed" : "Pending" })),
    modules: ["SIS","LMS","Attendance","Examination & Gradebook","Fees","Communication","Transport","Library","Hostel"].map((name, i) => ({ name, enabled: i < 5 })),
    activity: { lastActivity: "2026-12-10", activeUsers30d: 48, successfulLogins30d: 210 },
  };
}

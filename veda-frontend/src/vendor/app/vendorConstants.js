export const VENDOR_LOGO = `${process.env.PUBLIC_URL}/VedaSchool-Light-theme.svg`;

export const VENDOR_NAV = {
  primary: [
    { label: "Overview", path: "/vendor/overview", icon: "overview" },
  ],
  management: [
    { label: "Schools", path: "/vendor/schools", icon: "schools" },
  ],
  product: [
    { label: "Usage Analytics", path: "/vendor/usage", icon: "usage" },
  ],
  administration: [
    { label: "Audit Logs", path: "/vendor/audit-logs", icon: "audit" },
    { label: "Settings", path: "/vendor/settings", icon: "settings" },
  ],
};

export const PLANNED_NAV = {
  "Modules & Features": "View and manage the module catalog",
  "Plans": "Define pricing plans and included modules",
  "Subscriptions": "View school subscriptions and renewals",
  "Billing & Revenue": "Review school invoices, payments and revenue",
  "Support": "Manage school support requests",
  "Feedback": "Review feedback and feature requests",
  "Communication": "Send authorized school announcements",
  "System Health": "Monitor availability and service errors",
  "Integrations": "Monitor and manage external integrations",
  "Release Management": "Manage release information and staged rollouts",
  "Vendor Team": "Manage internal vendor accounts and permissions",
};

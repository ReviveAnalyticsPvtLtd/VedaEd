export const vendorQueryKeys = {
  overview: (filters) => ["vendor", "overview", filters],
  schools: (filters) => ["vendor", "schools", filters],
  schoolDetail: (id) => ["vendor", "schools", "detail", id],
  usage: (filters) => ["vendor", "usage", filters],
  auditLogs: (filters) => ["vendor", "audit", filters],
};

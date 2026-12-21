import api from "../../services/apiClient";

const ADMIN_BASE = "/compliance";
const SUPER_ADMIN_BASE = "/superadmin/compliance";
const PAGE_SIZE = 200;

const listAll = async (path, params = {}) => {
  const items = [];
  let page = 1;
  let totalPages = 1;

  do {
    const response = await api.get(path, {
      params: { ...params, page, limit: PAGE_SIZE },
    });
    const payload = response.data || {};
    if (Array.isArray(payload.data)) items.push(...payload.data);
    totalPages = Math.max(1, Number(payload.meta?.totalPages) || 1);
    page += 1;
  } while (page <= totalPages);

  return items;
};

export const complianceAPI = {
  // Overview
  getOverview: async () => (await api.get(`${ADMIN_BASE}/overview`)).data,

  // Requirements
  listRequirements: async (params = {}) =>
    (await api.get(`${ADMIN_BASE}/requirements`, { params })).data,

  getRequirement: async (id) =>
    (await api.get(`${ADMIN_BASE}/requirements/${id}`)).data,

  createRequirement: async (payload) =>
    (await api.post(`${ADMIN_BASE}/requirements`, payload)).data,

  updateRequirement: async (id, payload) =>
    (await api.put(`${ADMIN_BASE}/requirements/${id}`, payload)).data,

  archiveRequirement: async (id) =>
    (await api.delete(`${ADMIN_BASE}/requirements/${id}`)).data,

  setRequirementOverride: async (id, payload) =>
    (await api.patch(`${ADMIN_BASE}/requirements/${id}/override`, payload)).data,

  // Documents
  listDocuments: async (params = {}) =>
    (await api.get(`${ADMIN_BASE}/documents`, { params })).data,

  getDocument: async (id) => (await api.get(`${ADMIN_BASE}/documents/${id}`)).data,

  createDocument: async (formData) =>
    (await api.post(`${ADMIN_BASE}/documents`, formData)).data,

  updateDocument: async (id, formData) =>
    (await api.put(`${ADMIN_BASE}/documents/${id}`, formData)).data,

  deleteDocument: async (id) =>
    (await api.delete(`${ADMIN_BASE}/documents/${id}`)).data,

  downloadDocument: async (id) => {
    try {
      return await api.get(`${ADMIN_BASE}/documents/${id}/download`, {
        responseType: "blob",
      });
    } catch (error) {
      if (typeof Blob !== "undefined" && error?.response?.data instanceof Blob) {
        try {
          const text = await error.response.data.text();
          error.response.data = JSON.parse(text);
        } catch (_) {
          // Keep the original error when the body is not JSON.
        }
      }
      throw error;
    }
  },

  // Inspections
  listInspections: async (params = {}) =>
    (await api.get(`${ADMIN_BASE}/inspections`, { params })).data,

  getInspection: async (id) =>
    (await api.get(`${ADMIN_BASE}/inspections/${id}`)).data,

  createInspection: async (payload) =>
    (await api.post(`${ADMIN_BASE}/inspections`, payload)).data,

  updateInspection: async (id, payload) =>
    (await api.put(`${ADMIN_BASE}/inspections/${id}`, payload)).data,

  deleteInspection: async (id) =>
    (await api.delete(`${ADMIN_BASE}/inspections/${id}`)).data,

  // Renewals
  listRenewals: async (params = {}) =>
    (await api.get(`${ADMIN_BASE}/renewals`, { params })).data,

  listRequirementRenewals: async (requirementId) =>
    (await api.get(`${ADMIN_BASE}/requirements/${requirementId}/renewals`)).data,

  getRenewal: async (id) => (await api.get(`${ADMIN_BASE}/renewals/${id}`)).data,

  createRenewal: async (requirementId, payload) =>
    (await api.post(`${ADMIN_BASE}/requirements/${requirementId}/renewals`, payload))
      .data,

  updateRenewal: async (id, payload) =>
    (await api.put(`${ADMIN_BASE}/renewals/${id}`, payload)).data,

  deleteRenewal: async (id) =>
    (await api.delete(`${ADMIN_BASE}/renewals/${id}`)).data,
};

export const superAdminComplianceAPI = {
  getMeta: async () => (await api.get(`${SUPER_ADMIN_BASE}/meta`)).data,
  getOverview: async () => (await api.get(`${SUPER_ADMIN_BASE}/overview`)).data,

  listAllRules: async (params = {}) =>
    listAll(`${SUPER_ADMIN_BASE}/rules`, params),
  listRules: async (params = {}) =>
    (await api.get(`${SUPER_ADMIN_BASE}/rules`, { params })).data,
  getRule: async (id) => (await api.get(`${SUPER_ADMIN_BASE}/rules/${id}`)).data,
  createRule: async (payload) =>
    (await api.post(`${SUPER_ADMIN_BASE}/rules`, payload)).data,
  updateRule: async (id, payload) =>
    (await api.put(`${SUPER_ADMIN_BASE}/rules/${id}`, payload)).data,
  updateRuleStatus: async (id, status) =>
    (await api.patch(`${SUPER_ADMIN_BASE}/rules/${id}/status`, { status })).data,

  listApplicability: async (params = {}) =>
    (await api.get(`${SUPER_ADMIN_BASE}/applicability`, { params })).data,
  getApplicability: async (id) =>
    (await api.get(`${SUPER_ADMIN_BASE}/rules/${id}/applicability`)).data,
  updateApplicability: async (id, payload) =>
    (await api.put(`${SUPER_ADMIN_BASE}/rules/${id}/applicability`, payload)).data,

  listAllTemplates: async (params = {}) =>
    listAll(`${SUPER_ADMIN_BASE}/templates`, params),
  listTemplates: async (params = {}) =>
    (await api.get(`${SUPER_ADMIN_BASE}/templates`, { params })).data,
  getTemplate: async (id) =>
    (await api.get(`${SUPER_ADMIN_BASE}/templates/${id}`)).data,
  createTemplate: async (payload) =>
    (await api.post(`${SUPER_ADMIN_BASE}/templates`, payload)).data,
  updateTemplate: async (id, payload) =>
    (await api.put(`${SUPER_ADMIN_BASE}/templates/${id}`, payload)).data,
  updateTemplateStatus: async (id, status) =>
    (await api.patch(`${SUPER_ADMIN_BASE}/templates/${id}/status`, { status }))
      .data,
};

export default {
  admin: complianceAPI,
  superAdmin: superAdminComplianceAPI,
};

import api from "./apiClient";

export const accessAPI = {
  async getEntitlements() {
    const response = await api.get("/auth/entitlements");
    return response.data;
  },

  async getAccessRevision() {
    const response = await api.get("/auth/access-revision");
    return response.data;
  },
};

export default accessAPI;

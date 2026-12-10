import { useEffect, useState, useCallback } from "react";
import { useNavigate, useParams, useLocation } from "react-router-dom";
import PageHeader from "./components/PageHeader";
import AdminForm from "./components/AdminForm";
import AccessSummary from "./components/AccessSummary";
import SystemValidation from "./components/SystemValidation";
import { superadminIdentityAPI } from "../../services/superadminIdentityAPI";
import { isValidPhone, mergePermissionModules } from "./constants";
import { toastBannerClassName } from "../../utils/toastMessageStyle";
import { getAdminStatusDisplay } from "./utils/adminStatusDisplay";
import useIdentityMeta from "./hooks/useIdentityMeta";

const BASE = "/superadmin-front/identity-access";

export default function EditAdmin() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { meta } = useIdentityMeta();
  const [form, setForm] = useState(null);
  const [checks, setChecks] = useState([]);
  const [validating, setValidating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");

  useEffect(() => {
    const draftMsg = location.state?.draftSavedMessage;
    if (!draftMsg) return;
    setToast(draftMsg);
    navigate(".", { replace: true, state: {} });
  }, [location.state, navigate]);

  useEffect(() => {
    superadminIdentityAPI
      .getAdmin(id)
      .then((res) =>
        setForm({
          ...res.data,
          permissions: mergePermissionModules(res.data?.permissions),
        })
      )
      .catch((err) => setError(err.message));
  }, [id]);

  const runValidation = useCallback(async () => {
    if (!form) return;
    setValidating(true);
    try {
      const res = await superadminIdentityAPI.validateAccess(form);
      setChecks(res.data?.checks || []);
    } catch {
      setChecks([]);
    } finally {
      setValidating(false);
    }
  }, [form]);

  useEffect(() => {
    if (!form) return;
    const t = setTimeout(runValidation, 400);
    return () => clearTimeout(t);
  }, [form, runValidation]);

  const save = async () => {
    setSaving(true);
    setError("");
    setToast("");
    try {
      const { confirmPassword, isSelf, isSuperAdmin, accountRole, ...rest } = form;
      await superadminIdentityAPI.updateAdmin(id, {
        ...rest,
        isDraft: false,
        strictValidate: true,
      });
      navigate(`${BASE}/admins/${id}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const saveDraft = async () => {
    if (!form) return;
    if (form.phone && !isValidPhone(form.phone)) {
      setError("Phone number must be 10–15 digits.");
      return;
    }
    setSaving(true);
    setError("");
    setToast("");
    try {
      const { confirmPassword, isSelf, isSuperAdmin, accountRole, ...rest } = form;
      await superadminIdentityAPI.updateAdmin(id, {
        ...rest,
        isDraft: true,
        strictValidate: false,
      });
      setForm((f) => ({ ...f, isDraft: true }));
      setToast("Draft saved.");
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  if (!form) {
    return (
      <div className="p-6 text-gray-500">
        {error || "Loading..."}
      </div>
    );
  }

  return (
    <div
      className="min-h-full bg-gray-100 p-0"
    >
      <PageHeader
        breadcrumbs={[
          { label: "Dashboard", to: "/superadmin-front/dashboard" },
          { label: "Identity & Access", to: `${BASE}/admins` },
          { label: "Edit Admin" },
        ]}
        separator=" / "
        title="Edit Admin"
        subtitle={form.email}
      />

      {toast && (
        <p
          className={`mb-4 text-sm rounded-lg px-3 py-2 border font-medium ${toastBannerClassName(toast)}`}
        >
          {toast}
        </p>
      )}
      {error && (
        <p className="mb-4 text-sm text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2">
          {error}
        </p>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-3">
          <AdminForm
            form={form}
            meta={meta}
            onChange={setForm}
            onPermissionsChange={(permissions) =>
              setForm((f) => ({ ...f, permissions }))
            }
          />
          <div className="flex flex-wrap justify-end gap-3">
            {form.isDraft && (
              <button
                type="button"
                disabled={saving}
                onClick={saveDraft}
                className="px-4 py-2 rounded-lg border border-gray-300 text-sm font-medium
                  text-gray-700 bg-white hover:bg-gray-50 disabled:opacity-50"
              >
                Save Draft
              </button>
            )}
            <button
              type="button"
              onClick={() => navigate(`${BASE}/admins/${id}`)}
              className="px-4 py-2 rounded-lg border border-gray-300 text-sm text-gray-700"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={save}
              className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium
                hover:bg-indigo-700 disabled:opacity-50"
            >
              {saving ? "Saving..." : "Save Changes"}
            </button>
          </div>
        </div>
        <div className="space-y-4">
          <AccessSummary
            form={form}
            statusLabel={getAdminStatusDisplay(form).label}
          />
          <SystemValidation checks={checks} loading={validating} />
        </div>
      </div>
    </div>
  );
}

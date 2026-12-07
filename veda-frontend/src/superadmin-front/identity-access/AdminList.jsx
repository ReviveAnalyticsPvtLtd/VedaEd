import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  FiPlus,
  FiSearch,
  FiEye,
  FiEdit2,
  FiUserCheck,
  FiUserX,
  FiTrash2,
  FiShield,
} from "react-icons/fi";
import PageHeader from "./components/PageHeader";
import ConfirmActionModal from "./components/ConfirmActionModal";
import { superadminIdentityAPI } from "../../services/superadminIdentityAPI";
import useIdentityMeta from "./hooks/useIdentityMeta";
import { INVITE_STATUS } from "./constants";
import { toastBannerClassName } from "../../utils/toastMessageStyle";
import AdminStatusBadge from "./components/AdminStatusBadge";
import { useAuth } from "../../access/AuthProvider";

const BASE = "/superadmin-front/identity-access";
const SELF_PROTECTION_MESSAGE =
  "You cannot delete or deactivate your own Super Admin account.";

export default function AdminList() {
  const navigate = useNavigate();
  const location = useLocation();
  const { userId: currentUserId } = useAuth();
  const { meta } = useIdentityMeta();
  const [admins, setAdmins] = useState([]);
  const [search, setSearch] = useState("");
  const [adminType, setAdminType] = useState("");
  const [status, setStatus] = useState("");
  const [inviteStatus, setInviteStatus] = useState("");
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [toast, setToast] = useState("");
  const [pendingAction, setPendingAction] = useState(null);
  const [actionBusy, setActionBusy] = useState(false);

  const isOwnAccount = (admin) =>
    Boolean(
      admin?.isSelf ||
        (currentUserId &&
          admin?.userId &&
          String(admin.userId) === String(currentUserId))
    );

  const load = () => {
    setLoading(true);
    superadminIdentityAPI
      .listAdmins({ search, adminType, status, inviteStatus })
      .then((res) => setAdmins(res.data || []))
      .catch((err) => setMessage(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    const incomingToast = location.state?.toastMessage;
    if (!incomingToast) return;
    setToast(incomingToast);
    navigate(".", { replace: true, state: {} });
  }, [location.state, navigate]);

  useEffect(() => {
    load();
  }, [search, adminType, status, inviteStatus]);

  const handleStatusClick = async (admin) => {
    setMessage("");
    setToast("");

    if (isOwnAccount(admin) && admin.status === "active") {
      setMessage(SELF_PROTECTION_MESSAGE);
      return;
    }

    if (admin.status === "active") {
      setPendingAction({ type: "deactivate", admin });
      return;
    }

    try {
      await superadminIdentityAPI.updateStatus(admin._id, "active");
      setToast(`${admin.fullName} has been reactivated.`);
      load();
    } catch (err) {
      setMessage(err.message);
    }
  };

  const handleDeleteClick = (admin) => {
    setMessage("");
    setToast("");

    if (isOwnAccount(admin)) {
      setMessage(SELF_PROTECTION_MESSAGE);
      return;
    }

    setPendingAction({ type: "delete", admin });
  };

  const confirmPendingAction = async () => {
    if (!pendingAction) return;
    const { type, admin } = pendingAction;

    if (isOwnAccount(admin)) {
      setPendingAction(null);
      setMessage(SELF_PROTECTION_MESSAGE);
      return;
    }

    setActionBusy(true);
    setMessage("");
    try {
      if (type === "deactivate") {
        await superadminIdentityAPI.updateStatus(admin._id, "inactive");
        setToast(`${admin.fullName} has been deactivated.`);
      } else if (type === "delete") {
        await superadminIdentityAPI.deleteAdmin(admin._id);
        setToast(`${admin.fullName} has been deleted.`);
      }
      setPendingAction(null);
      load();
    } catch (err) {
      setMessage(err.message);
      setPendingAction(null);
    } finally {
      setActionBusy(false);
    }
  };

  const hasOwnSuperAdminInList = admins.some((admin) => isOwnAccount(admin));

  return (
    <div className="min-h-full bg-gray-100 p-0 ">
      <PageHeader
        breadcrumbs={[
          { label: "Dashboard", to: "/superadmin-front/dashboard" },
          { label: "Identity & Access" },
        ]}
        separator=" / "
        title="Access & Admin Management"
        subtitle="Create secure platform, school, campus, finance, academic, and support admins."
        action={
          <Link
            to={`${BASE}/admins/create`}
            className="inline-flex items-center gap-2 bg-indigo-600 text-white
              px-4 py-2 rounded-lg text-sm font-medium hover:bg-indigo-700 shadow-sm"
          >
            <FiPlus /> Invite Admin
          </Link>
        }
      />

      {hasOwnSuperAdminInList && (
        <div
          role="status"
          className="mb-4 flex items-center gap-2.5 text-sm text-indigo-800 bg-indigo-50 border border-indigo-200 rounded-lg px-3.5 py-2.5"
        >
          <FiShield className="shrink-0 text-indigo-600" />
          <span>{SELF_PROTECTION_MESSAGE}</span>
        </div>
      )}

      {toast && (
        <p
          className={`mb-4 text-sm rounded-lg px-3 py-2 border font-medium ${toastBannerClassName(toast)}`}
        >
          {toast}
        </p>
      )}
      {message && (
        <p className="mb-4 text-sm text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2">
          {message}
        </p>
      )}

      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4 mb-4">
        <div className="flex flex-wrap gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name, email, or employee ID..."
              className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded-lg text-sm
                focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
            />
          </div>
          <select
            value={adminType}
            onChange={(e) => setAdminType(e.target.value)}
            className="border border-gray-300 rounded-lg px-3 py-2 text-sm"
          >
            <option value="">All admin types</option>
            {(meta?.adminTypes || []).map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="border border-gray-300 rounded-lg px-3 py-2 text-sm"
          >
            <option value="">All statuses</option>
            <option value="draft">Draft</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
          <select
            value={inviteStatus}
            onChange={(e) => setInviteStatus(e.target.value)}
            className="border border-gray-300 rounded-lg px-3 py-2 text-sm"
          >
            <option value="">All invite statuses</option>
            <option value="pending">{INVITE_STATUS.pending}</option>
            <option value="sent">{INVITE_STATUS.sent}</option>
            <option value="accepted">{INVITE_STATUS.accepted}</option>
          </select>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-50 text-left text-gray-600 border-b">
                <th className="px-5 py-3 font-medium">Name</th>
                <th className="px-4 py-3 font-medium">Employee ID</th>
                <th className="px-4 py-3 font-medium">Email</th>
                <th className="px-4 py-3 font-medium">Admin Type</th>
                <th className="px-4 py-3 font-medium">School</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-5 py-8 text-center text-gray-500">
                    Loading admins...
                  </td>
                </tr>
              ) : admins.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-8 text-center text-gray-500">
                    No admins found. Create your first admin.
                  </td>
                </tr>
              ) : (
                admins.map((admin) => {
                  const ownAccount = isOwnAccount(admin);
                  return (
                    <tr key={admin._id} className="border-t border-gray-100 hover:bg-gray-50">
                      <td className="px-5 py-3 font-medium text-gray-900">
                        <div className="flex flex-wrap items-center gap-2">
                          <span>{admin.fullName}</span>
                          {ownAccount && (
                            <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700">
                              You (Super Admin)
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-gray-600 font-mono text-xs">
                        {admin.employeeId || "—"}
                      </td>
                      <td className="px-4 py-3 text-gray-600">{admin.email}</td>
                      <td className="px-4 py-3 text-gray-600">{admin.adminType}</td>
                      <td className="px-4 py-3 text-gray-600">{admin.school || "—"}</td>
                      <td className="px-4 py-3">
                        <AdminStatusBadge admin={admin} />
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => navigate(`${BASE}/admins/${admin._id}`)}
                            className="p-2 rounded-lg hover:bg-indigo-50 text-indigo-600"
                            title="View"
                          >
                            <FiEye />
                          </button>
                          <button
                            type="button"
                            onClick={() => navigate(`${BASE}/admins/${admin._id}/edit`)}
                            className="p-2 rounded-lg hover:bg-blue-50 text-blue-600"
                            title="Edit"
                          >
                            <FiEdit2 />
                          </button>
                          {!admin.isDraft && (
                            <button
                              type="button"
                              disabled={ownAccount}
                              aria-disabled={ownAccount}
                              onClick={() => handleStatusClick(admin)}
                              className={`p-2 rounded-lg ${
                                ownAccount
                                  ? "text-gray-300 cursor-not-allowed"
                                  : admin.status === "active"
                                    ? "hover:bg-red-50 text-red-600"
                                    : "hover:bg-green-50 text-green-600"
                              }`}
                              title={
                                ownAccount
                                  ? SELF_PROTECTION_MESSAGE
                                  : admin.status === "active"
                                    ? "Deactivate"
                                    : "Activate"
                              }
                            >
                              {admin.status === "active" ? <FiUserX /> : <FiUserCheck />}
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={ownAccount}
                            aria-disabled={ownAccount}
                            onClick={() => handleDeleteClick(admin)}
                            className={`p-2 rounded-lg ${
                              ownAccount
                                ? "text-gray-300 cursor-not-allowed"
                                : "hover:bg-red-50 text-red-600"
                            }`}
                            title={ownAccount ? SELF_PROTECTION_MESSAGE : "Delete"}
                          >
                            <FiTrash2 />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <ConfirmActionModal
        open={Boolean(pendingAction)}
        title={
          pendingAction?.type === "delete"
            ? "Delete Admin Account"
            : "Deactivate Admin Account"
        }
        description={
          pendingAction?.type === "delete"
            ? `Are you sure you want to permanently delete ${pendingAction?.admin?.fullName} (${pendingAction?.admin?.email})? This will remove their login access and cannot be undone.`
            : `Are you sure you want to deactivate ${pendingAction?.admin?.fullName} (${pendingAction?.admin?.email})? They will no longer be able to log in until reactivated.`
        }
        confirmLabel={
          pendingAction?.type === "delete" ? "Delete Admin" : "Deactivate Admin"
        }
        tone={pendingAction?.type === "delete" ? "danger" : "warning"}
        busy={actionBusy}
        onCancel={() => setPendingAction(null)}
        onConfirm={confirmPendingAction}
      />
    </div>
  );
}

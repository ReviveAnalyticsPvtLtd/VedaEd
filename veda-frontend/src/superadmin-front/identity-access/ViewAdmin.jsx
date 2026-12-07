import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { FiEdit2, FiUserCheck, FiUserX, FiTrash2, FiShield } from "react-icons/fi";
import PageHeader from "./components/PageHeader";
import AdminForm from "./components/AdminForm";
import AccessSummary from "./components/AccessSummary";
import ConfirmActionModal from "./components/ConfirmActionModal";
import { superadminIdentityAPI } from "../../services/superadminIdentityAPI";
import useIdentityMeta from "./hooks/useIdentityMeta";
import { getAdminStatusDisplay } from "./utils/adminStatusDisplay";
import { toastBannerClassName } from "../../utils/toastMessageStyle";
import { useAuth } from "../../access/AuthProvider";

const BASE = "/superadmin-front/identity-access";
const SELF_PROTECTION_MESSAGE =
  "You cannot delete or deactivate your own Super Admin account.";

export default function ViewAdmin() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { userId: currentUserId } = useAuth();
  const { meta } = useIdentityMeta();
  const [admin, setAdmin] = useState(null);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [busy, setBusy] = useState(false);
  const [pendingAction, setPendingAction] = useState(null);
  const [actionBusy, setActionBusy] = useState(false);

  useEffect(() => {
    superadminIdentityAPI
      .getAdmin(id)
      .then((res) => setAdmin(res.data))
      .catch((err) => setError(err.message));
  }, [id]);

  const isOwnAccount = Boolean(
    admin?.isSelf ||
      (currentUserId &&
        admin?.userId &&
        String(admin.userId) === String(currentUserId))
  );

  const handleStatusClick = async () => {
    if (!admin) return;
    setError("");
    setToast("");

    if (isOwnAccount && admin.status === "active") {
      setError(SELF_PROTECTION_MESSAGE);
      return;
    }

    if (admin.status === "active") {
      setPendingAction("deactivate");
      return;
    }

    try {
      await superadminIdentityAPI.updateStatus(id, "active");
      setAdmin((a) => ({ ...a, status: "active" }));
      setToast(`${admin.fullName} has been reactivated.`);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDeleteClick = () => {
    setError("");
    setToast("");
    if (isOwnAccount) {
      setError(SELF_PROTECTION_MESSAGE);
      return;
    }
    setPendingAction("delete");
  };

  const confirmPendingAction = async () => {
    if (!admin || !pendingAction) return;
    if (isOwnAccount) {
      setPendingAction(null);
      setError(SELF_PROTECTION_MESSAGE);
      return;
    }

    setActionBusy(true);
    setError("");
    try {
      if (pendingAction === "deactivate") {
        await superadminIdentityAPI.updateStatus(id, "inactive");
        setAdmin((a) => ({ ...a, status: "inactive" }));
        setToast(`${admin.fullName} has been deactivated.`);
        setPendingAction(null);
      } else if (pendingAction === "delete") {
        await superadminIdentityAPI.deleteAdmin(id);
        setPendingAction(null);
        navigate(`${BASE}/admins`, {
          state: { toastMessage: `${admin.fullName} has been deleted.` },
        });
      }
    } catch (err) {
      setError(err.message);
      setPendingAction(null);
    } finally {
      setActionBusy(false);
    }
  };

  if (!admin && !error) {
    return (
      <div className="p-6 text-gray-500">
        Loading...
      </div>
    );
  }

  if (error && !admin) {
    return (
      <div className="p-6 text-red-600">
        {error}
      </div>
    );
  }

  const statusLabel = getAdminStatusDisplay(admin).label;

  const handleResendInvite = async () => {
    setBusy(true);
    try {
      const res = await superadminIdentityAPI.resendInvite(id);
      setAdmin(res.data);
      setToast(res.message || "Invitation resent successfully");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-full bg-gray-100 p-0">
      <PageHeader
        breadcrumbs={[
          { label: "Dashboard", to: "/superadmin-front/dashboard" },
          { label: "Identity & Access", to: `${BASE}/admins` },
          { label: admin.fullName },
        ]}
        separator=" / "
        title="View Admin"
        subtitle={admin.email}
        action={
          <div className="flex flex-wrap gap-2">
            {(admin.inviteStatus === "pending" || admin.inviteStatus === "sent") && (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleResendInvite}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium
                    border border-gray-300 text-gray-700 bg-white hover:bg-gray-50 disabled:opacity-50"
                >
                  {busy ? "Sending..." : "Resend Invite"}
                </button>
                <button
                  type="button"
                  onClick={() => navigate(`${BASE}/admins/${id}/invite-preview`)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium
                    border border-indigo-200 text-indigo-600 bg-indigo-50 hover:bg-indigo-100"
                >
                  View Invite
                </button>
              </>
            )}
            {!admin.isDraft && (
              <button
                type="button"
                disabled={isOwnAccount}
                aria-disabled={isOwnAccount}
                onClick={handleStatusClick}
                title={isOwnAccount ? SELF_PROTECTION_MESSAGE : undefined}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium border ${
                  isOwnAccount
                    ? "border-gray-200 text-gray-400 bg-gray-50 cursor-not-allowed"
                    : admin.status === "active"
                      ? "border-red-200 text-red-600 hover:bg-red-50"
                      : "border-green-200 text-green-600 hover:bg-green-50"
                }`}
              >
                {admin.status === "active" ? (
                  <>
                    <FiUserX /> Deactivate
                  </>
                ) : (
                  <>
                    <FiUserCheck /> Activate
                  </>
                )}
              </button>
            )}
            <button
              type="button"
              disabled={isOwnAccount}
              aria-disabled={isOwnAccount}
              onClick={handleDeleteClick}
              title={isOwnAccount ? SELF_PROTECTION_MESSAGE : undefined}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium border ${
                isOwnAccount
                  ? "border-gray-200 text-gray-400 bg-gray-50 cursor-not-allowed"
                  : "border-red-200 text-red-600 hover:bg-red-50"
              }`}
            >
              <FiTrash2 /> Delete
            </button>
            <Link
              to={`${BASE}/admins/${id}/edit`}
              className="inline-flex items-center gap-2 bg-indigo-600 text-white
                px-4 py-2 rounded-lg text-sm font-medium hover:bg-indigo-700"
            >
              <FiEdit2 /> Edit
            </Link>
          </div>
        }
      />

      {isOwnAccount && (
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
      {error && (
        <p className="mb-4 text-sm text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2">
          {error}
        </p>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2">
          <AdminForm
            form={admin}
            meta={meta}
            onChange={() => {}}
            readOnly
          />
        </div>
        <AccessSummary form={admin} statusLabel={statusLabel} variant="view" />
      </div>

      <button
        type="button"
        onClick={() => navigate(`${BASE}/admins`)}
        className="mt-6 text-sm text-indigo-600 hover:underline"
      >
        ← Back to admin list
      </button>

      <ConfirmActionModal
        open={Boolean(pendingAction)}
        title={
          pendingAction === "delete"
            ? "Delete Admin Account"
            : "Deactivate Admin Account"
        }
        description={
          pendingAction === "delete"
            ? `Are you sure you want to permanently delete ${admin.fullName} (${admin.email})? This will remove their login access and cannot be undone.`
            : `Are you sure you want to deactivate ${admin.fullName} (${admin.email})? They will no longer be able to log in until reactivated.`
        }
        confirmLabel={
          pendingAction === "delete" ? "Delete Admin" : "Deactivate Admin"
        }
        tone={pendingAction === "delete" ? "danger" : "warning"}
        busy={actionBusy}
        onCancel={() => setPendingAction(null)}
        onConfirm={confirmPendingAction}
      />
    </div>
  );
}

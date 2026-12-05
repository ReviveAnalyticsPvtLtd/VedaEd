import { useEffect, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import { FiAlertTriangle, FiRefreshCw, FiShieldOff } from "react-icons/fi";

const ACTION_LABELS = {
  view: "View",
  create: "Create",
  edit: "Edit",
  delete: "Delete",
};

const groupByModule = (changes = []) => {
  const grouped = new Map();

  for (const change of changes) {
    const moduleName = change?.module || "Module";
    if (!grouped.has(moduleName)) grouped.set(moduleName, []);
    grouped.get(moduleName).push(ACTION_LABELS[change.action] || change.action);
  }

  return Array.from(grouped.entries());
};

export default function PermissionChangeModal({ notice, onDismiss }) {
  const refreshButtonRef = useRef(null);

  const addedGroups = useMemo(
    () => groupByModule(notice?.added || []),
    [notice]
  );
  const removedGroups = useMemo(
    () => groupByModule(notice?.removed || []),
    [notice]
  );

  useEffect(() => {
    if (!notice) return undefined;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const focusTimer = window.setTimeout(() => {
      refreshButtonRef.current?.focus();
    }, 0);

    const handleKeyDown = (event) => {
      if (event.key === "Escape" && typeof onDismiss === "function") {
        onDismiss();
      }
    };
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [notice, onDismiss]);

  if (!notice) return null;

  const hasAdded = addedGroups.length > 0;
  const hasRemoved = removedGroups.length > 0;
  const title = hasAdded
    ? "New permissions added"
    : hasRemoved
      ? "Your permissions changed"
      : "Permissions updated";

  const handleRefresh = () => {
    window.location.reload();
  };

  const modal = (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-gray-900/50 px-4 py-6"
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="permission-change-title"
        aria-describedby="permission-change-description"
        className="w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl"
      >
        <div className="flex items-start gap-4 border-b border-gray-100 px-6 py-5">
          <div className="mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-indigo-600">
            <FiRefreshCw size={22} />
          </div>
          <div className="min-w-0">
            <h2
              id="permission-change-title"
              className="text-lg font-semibold text-gray-900"
            >
              {title}
            </h2>
            <p
              id="permission-change-description"
              className="mt-1 text-sm leading-6 text-gray-600"
            >
              Your access permissions were updated by an administrator. Please
              refresh the page to apply the new permissions.
            </p>
          </div>
        </div>

        <div className="max-h-72 space-y-4 overflow-y-auto px-6 py-5">
          {hasAdded && (
            <section>
              <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-emerald-700">
                <FiAlertTriangle size={14} /> New access
              </h3>
              <div className="mt-2 space-y-2">
                {addedGroups.map(([moduleName, actions]) => (
                  <div
                    key={`added-${moduleName}`}
                    className="rounded-lg border border-emerald-100 bg-emerald-50 px-3 py-2"
                  >
                    <p className="text-sm font-medium text-emerald-900">
                      {moduleName}
                    </p>
                    <p className="mt-0.5 text-xs text-emerald-700">
                      {actions.join(", ")}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {hasRemoved && (
            <section>
              <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-amber-700">
                <FiShieldOff size={14} /> Removed access
              </h3>
              <div className="mt-2 space-y-2">
                {removedGroups.map(([moduleName, actions]) => (
                  <div
                    key={`removed-${moduleName}`}
                    className="rounded-lg border border-amber-100 bg-amber-50 px-3 py-2"
                  >
                    <p className="text-sm font-medium text-amber-900">
                      {moduleName}
                    </p>
                    <p className="mt-0.5 text-xs text-amber-700">
                      {actions.join(", ")}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {!hasAdded && !hasRemoved && (
            <p className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-600">
              Your module access was updated. Refresh to load the latest
              permissions.
            </p>
          )}
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-gray-100 bg-gray-50 px-6 py-4 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onDismiss}
            className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
          >
            Later
          </button>
          <button
            ref={refreshButtonRef}
            type="button"
            onClick={handleRefresh}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
          >
            <FiRefreshCw size={16} /> Refresh page
          </button>
        </div>
      </div>
    </div>
  );

  if (typeof document === "undefined") return modal;
  return createPortal(modal, document.body);
}

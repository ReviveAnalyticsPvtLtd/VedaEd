// AdminCompliance.jsx
// React conversion of VedaSchool_Admin_Compliance_FINAL.html prototype

import React, { useState, useEffect, useRef, useCallback } from "react";
import { complianceAPI } from "./api";
import { Breadcrumbs } from "../../components/common/Breadcrumbs";
import {
  LABEL_CLASS,
  BTN_SM,
  FIELD_CLASS,
  FIELD_GROW_CLASS,
  CARD_HEAD_CLASS,
  TABLE_CLASS,
  ROW_CLASS,
  EMPTY_CLASS,
  MUTED_SMALL_CLASS,
} from "./constants";

// Admin-specific theme constants (shared values come from ./constants).
const INPUT_CLASS =
  "h-9 w-full rounded-md border border-[#d5dbe5] bg-white px-[10px] text-[13px] text-[#17191f] outline-none placeholder:text-[#9ba3b0] focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-gray-100 disabled:text-gray-500 disabled:cursor-not-allowed";
const SELECT_CLASS =
  "h-9 w-full rounded-md border border-[#d5dbe5] bg-white px-[10px] text-[13px] text-[#17191f] outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-gray-100 disabled:text-gray-500 disabled:cursor-not-allowed";
const TEXTAREA_CLASS =
  "min-h-[86px] w-full resize-y rounded-md border border-[#d5dbe5] bg-white px-[10px] pt-[9px] text-[13px] text-[#17191f] outline-none placeholder:text-[#9ba3b0] focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-gray-100 disabled:text-gray-500 disabled:cursor-not-allowed";
const BTN_BASE =
  "inline-flex h-9 cursor-pointer items-center justify-center rounded-md border px-[13px] text-[13px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-50";
const BTN_SECONDARY = `${BTN_BASE} border-[#cdd4de] bg-white text-[#263142] hover:bg-[#f8f9fb]`;
const BTN_PRIMARY = `${BTN_BASE} border-blue-600 bg-blue-600 text-white hover:bg-blue-700`;
const BTN_DANGER = `${BTN_BASE} border-[#e8b7bd] bg-white text-[#a92d37] hover:bg-[#fff1f2]`;
const CARD_CLASS = "mb-3 rounded-lg border border-[#e3e7ee] bg-white shadow-sm";
const TABLE_WRAP_CLASS = "overflow-x-auto";
const TH_CLASS =
  "whitespace-nowrap border-b border-[#e3e7ee] bg-[#fafbfc] px-[10px] py-[9px] text-left text-[11px] font-semibold text-[#505969]";
const TD_CLASS = "border-b border-[#edf0f4] p-[10px] align-middle text-[13px]";
const STATUS_BASE =
  "inline-flex items-center whitespace-nowrap rounded-[14px] px-2 py-1 text-[11px] font-semibold";

// Utility helpers
const getToday = () => {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
};

const toISODate = (date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const todayISO = () => toISODate(getToday());

const toDateOnly = (value) => {
  if (!value) return "";
  if (typeof value === "string") {
    const match = value.match(/^\d{4}-\d{2}-\d{2}/);
    return match ? match[0] : "";
  }
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return toISODate(value);
  }
  return "";
};

const formatDate = (value) => {
  const s = toDateOnly(value);
  if (!s) return "—";
  const d = new Date(`${s}T00:00:00`);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }).replace(/ /g, "-");
};

const statusClass = (s) =>
  s === "Compliant" ||
    s === "Valid" ||
    s === "Passed" ||
    s === "Renewed" ||
    s === "Completed" ||
    s === "Not Required"
    ? `${STATUS_BASE} bg-[#edf7f2] text-[#176b4f]`
    : s === "Due Soon" ||
      s === "Action Required" ||
      s === "In Progress" ||
      s === "Submitted" ||
      s === "Open"
      ? `${STATUS_BASE} bg-[#fff8e8] text-[#8a5a08]`
      : s === "Expired"
        ? `${STATUS_BASE} bg-[#fff1f2] text-[#a92d37]`
        : `${STATUS_BASE} bg-[#f1f3f6] text-[#5e6775]`;

const apiErrorMessage = (error) => {
  const data = error?.response?.data;
  if (data && typeof data === "object" && typeof data.message === "string" && data.message.trim()) {
    return data.message;
  }
  if (typeof data === "string" && data.trim()) return data;
  if (typeof error?.message === "string" && error.message.trim()) return error.message;
  return "Something went wrong. Please try again.";
};

const requirementToForm = (requirement) => ({
  name: requirement.name || "",
  category: requirement.category || "Custom",
  source: requirement.source || "Custom",
  owner: requirement.owner || "",
  certificateNumber: requirement.certificateNumber || "",
  issuingAuthority: requirement.issuingAuthority || "",
  issueDate: toDateOnly(requirement.issueDate),
  expiryDate: toDateOnly(requirement.expiryDate),
  overrideStatus: requirement.overrideStatus || "None",
  overrideReason: requirement.overrideReason || "",
  remarks: requirement.remarks || "",
});

const emptyRequirementForm = () => ({
  name: "",
  category: "Custom",
  source: "Custom",
  owner: "School Admin",
  certificateNumber: "",
  issuingAuthority: "",
  issueDate: "",
  expiryDate: "",
  overrideStatus: "None",
  overrideReason: "",
  remarks: "",
});

const documentToForm = (document) => ({
  requirementId: document.requirementId || "",
  file: null,
  originalName: document.originalName || "",
  issueDate: toDateOnly(document.issueDate),
  expiryDate: toDateOnly(document.expiryDate),
  notes: document.notes || "",
});

const inspectionToForm = (inspection) => ({
  inspectionDate: toDateOnly(inspection.inspectionDate),
  type: inspection.type || "",
  authority: inspection.authority || "",
  result: inspection.result || "Pending",
  findings: inspection.findings || "",
  correctiveAction: inspection.correctiveAction || "",
  dueDate: toDateOnly(inspection.dueDate),
  actionStatus: inspection.actionStatus || "Not Required",
  requirementId: inspection.requirementId || "",
});

const emptyInspectionForm = () => ({
  inspectionDate: todayISO(),
  type: "",
  authority: "",
  result: "Pending",
  findings: "",
  correctiveAction: "",
  dueDate: "",
  actionStatus: "Not Required",
  requirementId: "",
});

const AdminCompliance = () => {
  // API-backed data slices. The backend is the single source of truth for
  // statuses, evidence, expiry calculations and renewal state.
  const [requirements, setRequirements] = useState([]);
  const [documents, setDocuments] = useState([]);
  const [inspections, setInspections] = useState([]);
  const [renewals, setRenewals] = useState([]);
  const [overview, setOverview] = useState(null);

  const [activeTab, setActiveTab] = useState("overview");

  // UI state for filters/search
  const [reqSearch, setReqSearch] = useState("");
  const [reqStatus, setReqStatus] = useState("All");
  const [reqCategory, setReqCategory] = useState("All");
  const [docSearch, setDocSearch] = useState("");
  const [docStatus, setDocStatus] = useState("All");
  const [inspectionSearch, setInspectionSearch] = useState("");
  const [inspectionResult, setInspectionResult] = useState("All");
  const [renewalStatusFilter, setRenewalStatusFilter] = useState("All");
  const [renewalWindow, setRenewalWindow] = useState("all");

  // Drawer and overlay handling
  const [overlayVisible, setOverlayVisible] = useState(false);
  const [drawer, setDrawer] = useState(null); // 'requirement'|'document'|'inspection'|'renewal'|null
  const [drawerVisible, setDrawerVisible] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const exportMenuRef = useRef(null);
  const openFrameRef = useRef(null);
  const closeTimerRef = useRef(null);

  const [editingRequirementId, setEditingRequirementId] = useState(null);
  const [editingDocumentId, setEditingDocumentId] = useState(null);
  const [editingInspectionId, setEditingInspectionId] = useState(null);
  const [editingRenewalId, setEditingRenewalId] = useState(null);

  // Renewal drawer: the record being edited is the latest open cycle, while a
  // completed (Renewed) cycle starts a brand-new record on save.
  const [editingRenewalRecordId, setEditingRenewalRecordId] = useState(null);
  const [renewalMode, setRenewalMode] = useState("create");
  const [renewalHistory, setRenewalHistory] = useState([]);
  const [renewalLoading, setRenewalLoading] = useState(false);

  // Form fields (controlled)
  const [reqForm, setReqForm] = useState(emptyRequirementForm);
  const [docForm, setDocForm] = useState({
    requirementId: "",
    file: null,
    originalName: "",
    issueDate: "",
    expiryDate: "",
    notes: "",
  });
  const [inspForm, setInspForm] = useState(emptyInspectionForm);
  const [renewalForm, setRenewalForm] = useState({
    status: "Not Started",
    newExpiryDate: "",
    notes: "",
  });

  // Request/UX state
  const [loading, setLoading] = useState({
    overview: true,
    requirements: true,
    documents: true,
    inspections: true,
    renewals: true,
  });
  const [dataError, setDataError] = useState("");
  const [saving, setSaving] = useState(false);
  const [downloadingId, setDownloadingId] = useState(null);

  // Guards against a late detail response overwriting a newer drawer.
  const activeRequirementEditRef = useRef(null);
  const activeDocumentEditRef = useRef(null);
  const activeInspectionEditRef = useRef(null);
  const activeRenewalRef = useRef(null);

  // Toast
  const [toastMsg, setToastMsg] = useState("");
  const toastTimer = useRef(null);

  const loadOverview = useCallback(async () => {
    setLoading((prev) => ({ ...prev, overview: true }));
    try {
      const response = await complianceAPI.getOverview();
      setOverview(response?.data || null);
    } catch (error) {
      setDataError(apiErrorMessage(error));
    } finally {
      setLoading((prev) => ({ ...prev, overview: false }));
    }
  }, []);

  const loadRequirements = useCallback(async () => {
    setLoading((prev) => ({ ...prev, requirements: true }));
    try {
      const response = await complianceAPI.listRequirements({
        limit: 200,
        sort: "createdAt",
        order: "desc",
      });
      setRequirements(Array.isArray(response?.data) ? response.data : []);
    } catch (error) {
      setDataError(apiErrorMessage(error));
    } finally {
      setLoading((prev) => ({ ...prev, requirements: false }));
    }
  }, []);

  const loadDocuments = useCallback(async () => {
    setLoading((prev) => ({ ...prev, documents: true }));
    try {
      const response = await complianceAPI.listDocuments({ limit: 200 });
      setDocuments(Array.isArray(response?.data) ? response.data : []);
    } catch (error) {
      setDataError(apiErrorMessage(error));
    } finally {
      setLoading((prev) => ({ ...prev, documents: false }));
    }
  }, []);

  const loadInspections = useCallback(async () => {
    setLoading((prev) => ({ ...prev, inspections: true }));
    try {
      const response = await complianceAPI.listInspections({ limit: 200 });
      setInspections(Array.isArray(response?.data) ? response.data : []);
    } catch (error) {
      setDataError(apiErrorMessage(error));
    } finally {
      setLoading((prev) => ({ ...prev, inspections: false }));
    }
  }, []);

  const loadRenewals = useCallback(async () => {
    setLoading((prev) => ({ ...prev, renewals: true }));
    try {
      const response = await complianceAPI.listRenewals({ limit: 200 });
      setRenewals(Array.isArray(response?.data) ? response.data : []);
    } catch (error) {
      setDataError(apiErrorMessage(error));
    } finally {
      setLoading((prev) => ({ ...prev, renewals: false }));
    }
  }, []);

  const refreshAll = useCallback(async () => {
    setDataError("");
    await Promise.allSettled([
      loadOverview(),
      loadRequirements(),
      loadDocuments(),
      loadInspections(),
      loadRenewals(),
    ]);
  }, [
    loadOverview,
    loadRequirements,
    loadDocuments,
    loadInspections,
    loadRenewals,
  ]);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  const showToast = (msg) => {
    setToastMsg(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastMsg(""), 3200);
  };

  const showError = (error) => showToast(apiErrorMessage(error));

  const openDrawer = (type) => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (openFrameRef.current) {
      cancelAnimationFrame(openFrameRef.current);
    }
    setOverlayVisible(true);
    setDrawer(type);
    setDrawerVisible(false);
    // Mount the drawer off-screen first so the slide-in transition can run.
    openFrameRef.current = requestAnimationFrame(() => {
      setDrawerVisible(true);
      openFrameRef.current = null;
    });
  };
  const closeDrawers = () => {
    if (openFrameRef.current) {
      cancelAnimationFrame(openFrameRef.current);
      openFrameRef.current = null;
    }
    activeRequirementEditRef.current = null;
    activeDocumentEditRef.current = null;
    activeInspectionEditRef.current = null;
    activeRenewalRef.current = null;
    setDrawerVisible(false);
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    // Keep the drawer mounted until the slide-out transition finishes.
    closeTimerRef.current = setTimeout(() => {
      setOverlayVisible(false);
      setDrawer(null);
      setEditingRequirementId(null);
      setEditingDocumentId(null);
      setEditingInspectionId(null);
      setEditingRenewalId(null);
      setEditingRenewalRecordId(null);
      setRenewalHistory([]);
      setRenewalMode("create");
      setRenewalLoading(false);
      closeTimerRef.current = null;
    }, 180);
  };

  useEffect(
    () => () => {
      if (openFrameRef.current) cancelAnimationFrame(openFrameRef.current);
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
      if (toastTimer.current) clearTimeout(toastTimer.current);
    },
    []
  );

  // Close the export menu when clicking anywhere outside it.
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(event.target)) {
        setExportOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const startRequirement = async (requirementId = null) => {
    activeRequirementEditRef.current = requirementId;
    setEditingRequirementId(requirementId);
    if (requirementId) {
      const existing = requirements.find((x) => x.id === requirementId);
      setReqForm(existing ? requirementToForm(existing) : emptyRequirementForm());
      openDrawer("requirement");
      try {
        const response = await complianceAPI.getRequirement(requirementId);
        if (
          activeRequirementEditRef.current === requirementId &&
          response?.data
        ) {
          setReqForm(requirementToForm(response.data));
        }
      } catch (error) {
        showError(error);
      }
    } else {
      setReqForm(emptyRequirementForm());
      openDrawer("requirement");
    }
  };

  const saveRequirement = async () => {
    if (saving) return;
    if (!reqForm.name?.trim()) {
      showToast("Requirement name is required.");
      return;
    }
    if (
      reqForm.overrideStatus === "Not Applicable" &&
      !reqForm.overrideReason?.trim()
    ) {
      showToast(
        "A reason is required when marking a requirement Not Applicable."
      );
      return;
    }

    setSaving(true);
    try {
      // Only fields accepted by POST/PUT /requirements are sent here. The Not
      // Applicable override is a separate, reason-required backend action.
      const payload = {
        name: reqForm.name.trim(),
        category: reqForm.category || "Custom",
        source: reqForm.source || "Custom",
        owner: reqForm.owner || "",
        certificateNumber: reqForm.certificateNumber || "",
        issuingAuthority: reqForm.issuingAuthority || "",
        issueDate: reqForm.issueDate || "",
        expiryDate: reqForm.expiryDate || "",
        remarks: reqForm.remarks || "",
      };

      let targetId = editingRequirementId;
      if (editingRequirementId) {
        await complianceAPI.updateRequirement(editingRequirementId, payload);
      } else {
        const response = await complianceAPI.createRequirement(payload);
        targetId = response?.data?.id || null;
      }

      if (targetId) {
        const original = requirements.find((r) => r.id === targetId);
        const originalOverride = original?.overrideStatus || "None";
        const targetOverride = reqForm.overrideStatus || "None";

        if (targetOverride === "Not Applicable") {
          const reasonChanged =
            (reqForm.overrideReason || "").trim() !==
            (original?.overrideReason || "").trim();
          if (originalOverride !== "Not Applicable" || reasonChanged) {
            await complianceAPI.setRequirementOverride(targetId, {
              notApplicable: true,
              reason: reqForm.overrideReason.trim(),
            });
          }
        } else if (originalOverride === "Not Applicable") {
          await complianceAPI.setRequirementOverride(targetId, {
            notApplicable: false,
          });
        }
      }

      await refreshAll();
      closeDrawers();
      showToast("Requirement saved.");
    } catch (error) {
      showError(error);
    } finally {
      setSaving(false);
    }
  };

  const archiveRequirement = async () => {
    if (!editingRequirementId || saving) return;
    if (
      !window.confirm(
        "Archive this compliance requirement? Its documents and renewal history are retained for audit."
      )
    ) {
      return;
    }

    setSaving(true);
    try {
      await complianceAPI.archiveRequirement(editingRequirementId);
      await refreshAll();
      closeDrawers();
      showToast("Requirement archived.");
    } catch (error) {
      showError(error);
    } finally {
      setSaving(false);
    }
  };

  const startDocument = async (documentId = null) => {
    activeDocumentEditRef.current = documentId;
    setEditingDocumentId(documentId);
    if (documentId) {
      const existing = documents.find((x) => x.id === documentId);
      setDocForm(
        existing
          ? documentToForm(existing)
          : {
            requirementId: "",
            file: null,
            originalName: "",
            issueDate: "",
            expiryDate: "",
            notes: "",
          }
      );
      openDrawer("document");
      try {
        const response = await complianceAPI.getDocument(documentId);
        if (activeDocumentEditRef.current === documentId && response?.data) {
          setDocForm(documentToForm(response.data));
        }
      } catch (error) {
        showError(error);
      }
    } else {
      const firstRequirement =
        requirements.find((r) => r.status !== "Not Applicable") ||
        requirements[0];
      setDocForm({
        requirementId: firstRequirement?.id || "",
        file: null,
        originalName: "",
        issueDate: "",
        expiryDate: "",
        notes: "",
      });
      openDrawer("document");
    }
  };

  const handleDocFileChange = (e) => {
    const file = e.target.files[0];
    setDocForm((prev) => ({
      ...prev,
      file,
      originalName: file ? file.name : prev.originalName,
    }));
  };

  const saveDocument = async () => {
    if (saving) return;
    if (!docForm.requirementId) {
      showToast("Select a requirement.");
      return;
    }
    if (!docForm.file && !editingDocumentId) {
      showToast("Select a document file.");
      return;
    }

    setSaving(true);
    try {
      // Multipart field name is `file`, exactly as the backend expects. No
      // Content-Type is set so axios/browser add the correct boundary.
      const formData = new FormData();
      if (!editingDocumentId) {
        formData.append("requirementId", docForm.requirementId);
      }
      formData.append("issueDate", docForm.issueDate || "");
      formData.append("expiryDate", docForm.expiryDate || "");
      formData.append("notes", docForm.notes || "");
      if (docForm.file) formData.append("file", docForm.file);

      if (editingDocumentId) {
        await complianceAPI.updateDocument(editingDocumentId, formData);
      } else {
        await complianceAPI.createDocument(formData);
      }

      // A current document updates the requirement's effective expiry, so all
      // affected slices and the Overview are refreshed from the API.
      await refreshAll();
      closeDrawers();
      showToast(editingDocumentId ? "Document replaced." : "Document uploaded.");
    } catch (error) {
      showError(error);
    } finally {
      setSaving(false);
    }
  };

  const deleteDocument = async (documentId) => {
    if (saving) return;
    if (!window.confirm("Remove this compliance document?")) return;

    setSaving(true);
    try {
      await complianceAPI.deleteDocument(documentId);
      await refreshAll();
      showToast("Document removed.");
    } catch (error) {
      showError(error);
    } finally {
      setSaving(false);
    }
  };

  const downloadDocument = async (document) => {
    if (downloadingId) return;
    setDownloadingId(document.id);
    try {
      // Authenticated endpoint only; no public /uploads URL is constructed.
      const response = await complianceAPI.downloadDocument(document.id);
      const blob =
        response.data instanceof Blob
          ? response.data
          : new Blob([response.data]);
      const url = URL.createObjectURL(blob);
      const link = window.document.createElement("a");
      link.href = url;
      link.download = document.originalName || "compliance-document";
      window.document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      showError(error);
    } finally {
      setDownloadingId(null);
    }
  };

  const startInspection = async (inspectionId = null) => {
    activeInspectionEditRef.current = inspectionId;
    setEditingInspectionId(inspectionId);
    if (inspectionId) {
      const existing = inspections.find((x) => x.id === inspectionId);
      setInspForm(existing ? inspectionToForm(existing) : emptyInspectionForm());
      openDrawer("inspection");
      try {
        const response = await complianceAPI.getInspection(inspectionId);
        if (activeInspectionEditRef.current === inspectionId && response?.data) {
          setInspForm(inspectionToForm(response.data));
        }
      } catch (error) {
        showError(error);
      }
    } else {
      setInspForm(emptyInspectionForm());
      openDrawer("inspection");
    }
  };

  const saveInspection = async () => {
    if (saving) return;
    if (!inspForm.inspectionDate) {
      showToast("Inspection date is required.");
      return;
    }
    if (!inspForm.type?.trim() || !inspForm.authority?.trim()) {
      showToast("Inspection type and authority are required.");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        inspectionDate: inspForm.inspectionDate,
        type: inspForm.type.trim(),
        authority: inspForm.authority.trim(),
        result: inspForm.result || "Pending",
        findings: inspForm.findings || "",
        correctiveAction: inspForm.correctiveAction || "",
        dueDate: inspForm.dueDate || "",
        actionStatus: inspForm.actionStatus || "Not Required",
        requirementId: inspForm.requirementId || null,
      };

      if (editingInspectionId) {
        await complianceAPI.updateInspection(editingInspectionId, payload);
      } else {
        await complianceAPI.createInspection(payload);
      }

      await refreshAll();
      closeDrawers();
      showToast("Inspection saved.");
    } catch (error) {
      showError(error);
    } finally {
      setSaving(false);
    }
  };

  const archiveInspection = async () => {
    if (!editingInspectionId || saving) return;
    if (
      !window.confirm(
        "Archive this inspection? It will be removed from the active list but retained for audit."
      )
    ) {
      return;
    }

    setSaving(true);
    try {
      await complianceAPI.deleteInspection(editingInspectionId);
      await refreshAll();
      closeDrawers();
      showToast("Inspection archived.");
    } catch (error) {
      showError(error);
    } finally {
      setSaving(false);
    }
  };

  const loadRenewalHistory = async (requirementId) => {
    setRenewalLoading(true);
    try {
      const response = await complianceAPI.listRequirementRenewals(requirementId);
      if (activeRenewalRef.current !== requirementId) return;

      const history = Array.isArray(response?.data) ? response.data : [];
      setRenewalHistory(history);

      // The backend returns newest first. Only the latest live cycle is
      // editable; a completed (Renewed) cycle starts a new record.
      const latest = history[0] || null;
      if (latest && latest.status !== "Renewed") {
        setRenewalMode("update");
        setEditingRenewalRecordId(latest.id);
        setRenewalForm({
          status: latest.status,
          newExpiryDate: toDateOnly(latest.newExpiryDate),
          notes: latest.notes || "",
        });
      } else {
        setRenewalMode("create");
        setEditingRenewalRecordId(null);
        setRenewalForm({
          status: "Not Started",
          newExpiryDate: "",
          notes: "",
        });
      }
    } catch (error) {
      if (activeRenewalRef.current === requirementId) {
        setRenewalHistory([]);
        setRenewalMode("create");
        setEditingRenewalRecordId(null);
        showError(error);
      }
    } finally {
      if (activeRenewalRef.current === requirementId) {
        setRenewalLoading(false);
      }
    }
  };

  const startRenewal = (requirementId) => {
    activeRenewalRef.current = requirementId;
    setEditingRenewalId(requirementId);
    setRenewalHistory([]);
    setRenewalMode("create");
    setEditingRenewalRecordId(null);
    setRenewalLoading(true);

    const requirement = requirements.find((x) => x.id === requirementId);
    setRenewalForm({
      status: requirement?.renewalStatus || "Not Started",
      newExpiryDate: "",
      notes: "",
    });
    openDrawer("renewal");
    loadRenewalHistory(requirementId);
  };

  const saveRenewal = async () => {
    if (saving || !editingRenewalId) return;

    const status = renewalForm.status || "Not Started";
    if (status === "Renewed" && !renewalForm.newExpiryDate) {
      showToast("New expiry date is required when marking Renewed.");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        status,
        newExpiryDate: renewalForm.newExpiryDate || null,
        notes: renewalForm.notes || "",
      };

      if (renewalMode === "update" && editingRenewalRecordId) {
        await complianceAPI.updateRenewal(editingRenewalRecordId, payload);
      } else {
        await complianceAPI.createRenewal(editingRenewalId, payload);
      }

      await refreshAll();
      closeDrawers();
      showToast("Renewal saved.");
    } catch (error) {
      showError(error);
      // Another request may have created the open cycle between our read and
      // write. Re-read so the drawer switches to updating that cycle.
      if (error?.response?.data?.code === "RENEWAL_IN_PROGRESS") {
        await loadRenewalHistory(editingRenewalId);
      }
    } finally {
      setSaving(false);
    }
  };

  const deleteRenewalCycle = async () => {
    if (saving || !editingRenewalRecordId) return;
    if (
      !window.confirm(
        "Delete the current renewal cycle? Completed renewals are audit history and cannot be deleted."
      )
    ) {
      return;
    }

    setSaving(true);
    try {
      await complianceAPI.deleteRenewal(editingRenewalRecordId);
      await refreshAll();
      closeDrawers();
      showToast("Renewal cycle deleted.");
    } catch (error) {
      showError(error);
    } finally {
      setSaving(false);
    }
  };

  const renderSummary = () => {
    const summary = overview?.summary || {};
    // Counts come directly from GET /compliance/overview. Not Applicable is a
    // permitted override and is intentionally not a summary card.
    const counts = {
      Compliant: summary.compliant ?? 0,
      "Due Soon": summary.dueSoon ?? 0,
      Missing: summary.missing ?? 0,
      Expired: summary.expired ?? 0,
    };
    return (
      <div className="flex flex-wrap gap-6">
        {Object.entries(counts).map(([k, v]) => (
          <div className="flex items-baseline gap-[7px]" key={k}>
            <strong className="text-[18px] font-bold text-[#17191f]">{v}</strong>
            <span className="text-[12px] text-[#667085]">{k}</span>
          </div>
        ))}
      </div>
    );
  };

  const renderOverview = () => {
    if (!overview) {
      return (
        <div className={CARD_CLASS}>
          <div className={EMPTY_CLASS}>
            {loading.overview
              ? "Loading compliance overview…"
              : "Compliance overview is unavailable."}
          </div>
        </div>
      );
    }

    const actionReqs = Array.isArray(overview.actionNeeded)
      ? overview.actionNeeded
      : [];
    const upcoming = Array.isArray(overview.upcomingRenewals)
      ? overview.upcomingRenewals
      : [];

    return (
      <>
        <div className={CARD_CLASS}>
          <div className="p-[14px]">
            <div className="flex flex-wrap items-end gap-2">
              <div className={FIELD_CLASS}>
                <label className={LABEL_CLASS}>Academic Year</label>
                <select id="academicYear" className={SELECT_CLASS}>
                  <option>2026-27</option>
                  <option>2025-26</option>
                </select>
              </div>
              <div className="relative ml-auto" ref={exportMenuRef}>
                <button
                  type="button"
                  className={BTN_SECONDARY}
                  id="exportBtn"
                  onClick={() => setExportOpen((prev) => !prev)}
                >
                  Export ▾
                </button>
                <div className={`absolute right-0 top-10 z-20 min-w-[160px] rounded-lg border border-[#e3e7ee] bg-white py-1 shadow-lg ${exportOpen ? "block" : "hidden"}`} id="exportMenu">
                  <div
                    className="cursor-pointer px-3 py-2 text-[13px] text-[#17191f] hover:bg-[#f7f8fa] transition"
                    data-export="csv"
                    onClick={() => {
                      setExportOpen(false);
                      exportCSV();
                    }}
                  >
                    CSV
                  </div>
                  <div
                    className="cursor-pointer px-3 py-2 text-[13px] text-[#17191f] hover:bg-[#f7f8fa] transition"
                    data-export="print"
                    onClick={() => {
                      setExportOpen(false);
                      window.print();
                    }}
                  >
                    Print / PDF
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div className={CARD_CLASS}>
          <div className={CARD_HEAD_CLASS}>
            <h2 className="m-0 text-[14px] font-semibold text-gray-900">Compliance Summary</h2>
            <div id="summary">
              {renderSummary()}
            </div>
          </div>
        </div>
        <div className="grid grid-cols-[1.4fr_0.8fr] gap-3 max-[900px]:grid-cols-1">
          <div className={CARD_CLASS}>
            <div className={CARD_HEAD_CLASS}>
              <h2 className="m-0 text-[14px] font-semibold text-gray-900">Requirements Requiring Action</h2>
              <button
                type="button"
                className={`${BTN_PRIMARY} ${BTN_SM}`}
                id="addCustomOverview"
                onClick={() => startRequirement(null)}
              >
                + Add Custom Requirement
              </button>
            </div>
            <div className={TABLE_WRAP_CLASS}>
              <table className={TABLE_CLASS}>
                <thead>
                  <tr>
                    <th className={TH_CLASS}>Requirement</th>
                    <th className={TH_CLASS}>Status</th>
                    <th className={TH_CLASS}>Expiry</th>
                    <th className={TH_CLASS}>Owner</th>
                    <th className={TH_CLASS}>Action</th>
                  </tr>
                </thead>
                <tbody id="actionRows">
                  {actionReqs.length ? (
                    actionReqs.map((r) => (
                      <tr key={r.id} className={ROW_CLASS}>
                        <td className={TD_CLASS}>
                          <strong className="text-[#17191f]">{r.name}</strong>
                        </td>
                        <td className={TD_CLASS}>
                          <span className={statusClass(r.status)}> {r.status} </span>
                        </td>
                        <td className={TD_CLASS}>{formatDate(r.expiryDate)}</td>
                        <td className={TD_CLASS}>{r.owner}</td>
                        <td className={TD_CLASS}>
                          <button className={`${BTN_SECONDARY} ${BTN_SM}`} onClick={() => startRequirement(r.id)}>
                            View
                          </button>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={5} className={EMPTY_CLASS}>
                        No requirements currently need action.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
          <div className={CARD_CLASS}>
            <div className={CARD_HEAD_CLASS}>
              <h2 className="m-0 text-[14px] font-semibold text-gray-900">Upcoming Renewals</h2>
            </div>
            <div className="p-[14px]" id="renewalPreview">
              {upcoming.length ? (
                upcoming.map((r) => (
                  <div className="grid grid-cols-[180px_1fr] border-t border-[#edf0f4] first:border-t-0 py-[9px]" key={r.id}>
                    <div className="text-[12px] text-[#667085]">{r.name}</div>
                    <div>
                      <strong className="text-[13px] font-semibold text-[#17191f]">{formatDate(r.expiryDate)}</strong>
                      <div className={MUTED_SMALL_CLASS}>
                        {r.daysRemaining === null || r.daysRemaining === undefined
                          ? "Expiry date unavailable"
                          : r.daysRemaining < 0
                            ? "Expired"
                            : `${r.daysRemaining} days remaining`}
                      </div>
                    </div>
                  </div>
                ))
              ) : (
                <div className={EMPTY_CLASS}>No renewals due in the next 90 days.</div>
              )}
            </div>
          </div>
        </div>
      </>
    );
  };

  const renderRequirements = () => {
    const q = reqSearch.trim().toLowerCase();
    const filtered = requirements.filter((r) => {
      const matchesSearch = !q || (r.name || "").toLowerCase().includes(q);
      // `status` is computed and returned by the backend.
      const matchesStatus = reqStatus === "All" || r.status === reqStatus;
      const matchesCat = reqCategory === "All" || r.category === reqCategory;
      return matchesSearch && matchesStatus && matchesCat;
    });
    return (
      <>
        <div className={CARD_CLASS}>
          <div className="p-[14px]">
            <div className="flex flex-wrap items-end gap-2">
              <div className={FIELD_GROW_CLASS}>
                <label className={LABEL_CLASS}>Search</label>
                <input
                  id="reqSearch"
                  className={INPUT_CLASS}
                  placeholder="Search requirement"
                  value={reqSearch}
                  onChange={(e) => setReqSearch(e.target.value)}
                />
              </div>
              <div className={FIELD_CLASS}>
                <label className={LABEL_CLASS}>Status</label>
                <select
                  id="reqStatus"
                  className={SELECT_CLASS}
                  value={reqStatus}
                  onChange={(e) => setReqStatus(e.target.value)}
                >
                  <option>All</option>
                  <option>Compliant</option>
                  <option>Due Soon</option>
                  <option>Missing</option>
                  <option>Expired</option>
                  <option>Not Applicable</option>
                </select>
              </div>
              <div className={FIELD_CLASS}>
                <label className={LABEL_CLASS}>Category</label>
                <select
                  id="reqCategory"
                  className={SELECT_CLASS}
                  value={reqCategory}
                  onChange={(e) => setReqCategory(e.target.value)}
                >
                  <option>All</option>
                  <option>Affiliation</option>
                  <option>Safety</option>
                  <option>Health</option>
                  <option>Transport</option>
                  <option>Staff</option>
                  <option>Custom</option>
                </select>
              </div>
              <button className={`${BTN_PRIMARY} ml-auto`} id="addCustomBtn" onClick={() => startRequirement(null)}>
                + Add Custom Requirement
              </button>
            </div>
          </div>
        </div>
        <div className={CARD_CLASS}>
          <div className={CARD_HEAD_CLASS}>
            <div>
              <h2 className="m-0 text-[14px] font-semibold text-gray-900">Requirements</h2>
              <span className={MUTED_SMALL_CLASS}>School-level compliance register</span>
            </div>
          </div>
          <div className={TABLE_WRAP_CLASS}>
            <table className={TABLE_CLASS}>
              <thead>
                <tr>
                  <th className={TH_CLASS}>Requirement</th>
                  <th className={TH_CLASS}>Category</th>
                  <th className={TH_CLASS}>Source</th>
                  <th className={TH_CLASS}>Status</th>
                  <th className={TH_CLASS}>Expiry</th>
                  <th className={TH_CLASS}>Owner</th>
                  <th className={TH_CLASS}>Action</th>
                </tr>
              </thead>
              <tbody id="reqRows">
                {loading.requirements && !requirements.length ? (
                  <tr>
                    <td colSpan={7} className={EMPTY_CLASS}>
                      Loading requirements…
                    </td>
                  </tr>
                ) : filtered.length ? (
                  filtered.map((r) => (
                    <tr key={r.id} className={ROW_CLASS}>
                      <td className={TD_CLASS}>
                        <strong className="text-[#17191f]">{r.name}</strong>
                      </td>
                      <td className={TD_CLASS}>{r.category}</td>
                      <td className={TD_CLASS}>{r.source}</td>
                      <td className={TD_CLASS}>
                        <span className={statusClass(r.status)}> {r.status} </span>
                      </td>
                      <td className={TD_CLASS}>{formatDate(r.expiryDate)}</td>
                      <td className={TD_CLASS}>{r.owner}</td>
                      <td className={TD_CLASS}>
                        <button className={`${BTN_SECONDARY} ${BTN_SM}`} onClick={() => startRequirement(r.id)}>
                          View / Edit
                        </button>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={7} className={EMPTY_CLASS}>
                      No requirements match the current filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </>
    );
  };

  const renderDocuments = () => {
    const q = docSearch.trim().toLowerCase();
    const filtered = documents.filter((d) => {
      const req = requirements.find((x) => String(x.id) === String(d.requirementId));
      const match =
        !q ||
        (d.originalName || "").toLowerCase().includes(q) ||
        (req && (req.name || "").toLowerCase().includes(q));
      return match && (docStatus === "All" || d.status === docStatus);
    });
    return (
      <>
        <div className={CARD_CLASS}>
          <div className="p-[14px]">
            <div className="flex flex-wrap items-end gap-2">
              <div className={FIELD_GROW_CLASS}>
                <label className={LABEL_CLASS}>Search</label>
                <input
                  id="docSearch"
                  className={INPUT_CLASS}
                  placeholder="Search document or requirement"
                  value={docSearch}
                  onChange={(e) => setDocSearch(e.target.value)}
                />
              </div>
              <div className={FIELD_CLASS}>
                <label className={LABEL_CLASS}>Status</label>
                <select
                  id="docStatus"
                  className={SELECT_CLASS}
                  value={docStatus}
                  onChange={(e) => setDocStatus(e.target.value)}
                >
                  <option>All</option>
                  <option>Valid</option>
                  <option>Due Soon</option>
                  <option>Expired</option>
                </select>
              </div>
              <button className={`${BTN_PRIMARY} ml-auto`} id="uploadDocBtn" onClick={() => startDocument(null)}>
                + Upload Document
              </button>
            </div>
          </div>
        </div>
        <div className={CARD_CLASS}>
          <div className={CARD_HEAD_CLASS}>
            <div>
              <h2 className="m-0 text-[14px] font-semibold text-gray-900">Documents</h2>
              <span className={MUTED_SMALL_CLASS}>Evidence linked to requirements</span>
            </div>
          </div>
          <div className={TABLE_WRAP_CLASS}>
            <table className={TABLE_CLASS}>
              <thead>
                <tr>
                  <th className={TH_CLASS}>Document</th>
                  <th className={TH_CLASS}>Requirement</th>
                  <th className={TH_CLASS}>Uploaded On</th>
                  <th className={TH_CLASS}>Expiry</th>
                  <th className={TH_CLASS}>Status</th>
                  <th className={TH_CLASS}>Action</th>
                </tr>
              </thead>
              <tbody id="docRows">
                {loading.documents && !documents.length ? (
                  <tr>
                    <td colSpan={6} className={EMPTY_CLASS}>
                      Loading documents…
                    </td>
                  </tr>
                ) : filtered.length ? (
                  filtered.map((d) => {
                    const req = requirements.find((x) => String(x.id) === String(d.requirementId));
                    return (
                      <tr key={d.id} className={ROW_CLASS}>
                        <td className={TD_CLASS}>
                          <strong className="text-[#17191f]">{d.originalName}</strong>
                        </td>
                        <td className={TD_CLASS}>{req ? req.name : "Unknown"}</td>
                        <td className={TD_CLASS}>{formatDate(d.uploadedAt)}</td>
                        <td className={TD_CLASS}>{formatDate(d.expiryDate)}</td>
                        <td className={TD_CLASS}>
                          <span className={statusClass(d.status)}> {d.status} </span>
                        </td>
                        <td className={TD_CLASS}>
                          <div className="flex flex-wrap gap-[6px]">
                            <button className={`${BTN_SECONDARY} ${BTN_SM}`} onClick={() => startDocument(d.id)}>
                              Replace
                            </button>
                            <button
                              className={`${BTN_SECONDARY} ${BTN_SM}`}
                              onClick={() => downloadDocument(d)}
                              disabled={downloadingId === d.id}
                            >
                              {downloadingId === d.id ? "Downloading…" : "Download"}
                            </button>
                            <button
                              className={`${BTN_DANGER} ${BTN_SM}`}
                              onClick={() => deleteDocument(d.id)}
                              disabled={saving}
                            >
                              Remove
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={6} className={EMPTY_CLASS}>
                      No documents found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </>
    );
  };

  const renderInspections = () => {
    const q = inspectionSearch.trim().toLowerCase();
    const filtered = inspections.filter((i) => {
      const match =
        !q ||
        (i.type || "").toLowerCase().includes(q) ||
        (i.authority || "").toLowerCase().includes(q);
      const statusMatch = inspectionResult === "All" || i.result === inspectionResult;
      return match && statusMatch;
    });
    return (
      <>
        <div className={CARD_CLASS}>
          <div className="p-[14px]">
            <div className="flex flex-wrap items-end gap-2">
              <div className={FIELD_GROW_CLASS}>
                <label className={LABEL_CLASS}>Search</label>
                <input
                  id="inspectionSearch"
                  className={INPUT_CLASS}
                  placeholder="Search inspection"
                  value={inspectionSearch}
                  onChange={(e) => setInspectionSearch(e.target.value)}
                />
              </div>
              <div className={FIELD_CLASS}>
                <label className={LABEL_CLASS}>Result</label>
                <select
                  id="inspectionResult"
                  className={SELECT_CLASS}
                  value={inspectionResult}
                  onChange={(e) => setInspectionResult(e.target.value)}
                >
                  <option>All</option>
                  <option>Passed</option>
                  <option>Action Required</option>
                  <option>Pending</option>
                </select>
              </div>
              <button
                className={`${BTN_PRIMARY} ml-auto max-[700px]:w-full`}
                id="addInspectionBtn"
                onClick={() => startInspection(null)}
              >
                + Add Inspection
              </button>
            </div>
          </div>
        </div>
        <div className={CARD_CLASS}>
          <div className={CARD_HEAD_CLASS}>
            <div>
              <h2 className="m-0 text-[14px] font-semibold text-gray-900">Inspections</h2>
              <span className={MUTED_SMALL_CLASS}>Findings and corrective actions</span>
            </div>
          </div>
          <div className={TABLE_WRAP_CLASS}>
            <table className={TABLE_CLASS}>
              <thead>
                <tr>
                  <th className={TH_CLASS}>Date</th>
                  <th className={TH_CLASS}>Type</th>
                  <th className={TH_CLASS}>Authority</th>
                  <th className={TH_CLASS}>Result</th>
                  <th className={TH_CLASS}>Corrective Action</th>
                  <th className={TH_CLASS}>Due Date</th>
                  <th className={TH_CLASS}>Action</th>
                </tr>
              </thead>
              <tbody id="inspectionRows">
                {loading.inspections && !inspections.length ? (
                  <tr>
                    <td colSpan={7} className={EMPTY_CLASS}>
                      Loading inspections…
                    </td>
                  </tr>
                ) : filtered.length ? (
                  filtered.map((i) => (
                    <tr key={i.id} className={ROW_CLASS}>
                      <td className={TD_CLASS}>{formatDate(i.inspectionDate)}</td>
                      <td className={TD_CLASS}>
                        <strong className="text-[#17191f]">{i.type}</strong>
                      </td>
                      <td className={TD_CLASS}>{i.authority}</td>
                      <td className={TD_CLASS}>
                        <span className={statusClass(i.result)}> {i.result} </span>
                      </td>
                      <td className={TD_CLASS}>
                        <div>{i.correctiveAction || "—"}</div>
                        <span className="mt-1 inline-flex rounded-xl bg-[#f2f4f7] px-[7px] py-[3px] text-[11px] font-medium text-[#5d6572]">
                          {i.actionStatus}
                        </span>
                      </td>
                      <td className={TD_CLASS}>{formatDate(i.dueDate)}</td>
                      <td className={TD_CLASS}>
                        <button className={`${BTN_SECONDARY} ${BTN_SM}`} onClick={() => startInspection(i.id)}>
                          View / Edit
                        </button>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={7} className={EMPTY_CLASS}>
                      No inspections found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </>
    );
  };

  const latestRenewalFor = (requirementId) =>
    renewals.find(
      (renewal) => String(renewal.requirementId) === String(requirementId)
    ) || null;

  const renewalCandidates = () =>
    requirements.filter(
      (r) => r.expiryDate && r.status !== "Not Applicable"
    );

  const renderRenewals = () => {
    const rows = renewalCandidates()
      .filter((r) => {
        const days = r.daysUntilExpiry;
        const hasDays = typeof days === "number";
        const statusOk =
          renewalStatusFilter === "All" ||
          r.renewalStatus === renewalStatusFilter;
        let windowOk = true;
        if (renewalWindow === "90") {
          windowOk = hasDays && days >= 0 && days <= 90;
        } else if (renewalWindow === "30") {
          windowOk = hasDays && days >= 0 && days <= 30;
        } else if (renewalWindow === "expired") {
          windowOk = hasDays && days < 0;
        }
        return statusOk && windowOk;
      })
      .sort((a, b) => (a.expiryDate || "").localeCompare(b.expiryDate || ""));

    return (
      <>
        <div className={CARD_CLASS}>
          <div className="p-[14px]">
            <div className="flex flex-wrap items-end gap-2">
              <div className={FIELD_CLASS}>
                <label className={LABEL_CLASS}>Renewal Status</label>
                <select
                  id="renewalStatusFilter"
                  className={SELECT_CLASS}
                  value={renewalStatusFilter}
                  onChange={(e) => setRenewalStatusFilter(e.target.value)}
                >
                  <option>All</option>
                  <option>Not Started</option>
                  <option>In Progress</option>
                  <option>Submitted</option>
                  <option>Renewed</option>
                </select>
              </div>
              <div className={FIELD_CLASS}>
                <label className={LABEL_CLASS}>Window</label>
                <select
                  id="renewalWindow"
                  className={SELECT_CLASS}
                  value={renewalWindow}
                  onChange={(e) => setRenewalWindow(e.target.value)}
                >
                  <option value="all">All</option>
                  <option value="90">Next 90 Days</option>
                  <option value="30">Next 30 Days</option>
                  <option value="expired">Expired</option>
                </select>
              </div>
            </div>
          </div>
        </div>
        <div className={CARD_CLASS}>
          <div className={CARD_HEAD_CLASS}>
            <div>
              <h2 className="m-0 text-[14px] font-semibold text-gray-900">Renewals</h2>
              <span className={MUTED_SMALL_CLASS}>Track expiring compliance items</span>
            </div>
          </div>
          <div className={TABLE_WRAP_CLASS}>
            <table className={TABLE_CLASS}>
              <thead>
                <tr>
                  <th className={TH_CLASS}>Requirement</th>
                  <th className={TH_CLASS}>Current Expiry</th>
                  <th className={TH_CLASS}>Days Remaining</th>
                  <th className={TH_CLASS}>Owner</th>
                  <th className={TH_CLASS}>Renewal Status</th>
                  <th className={TH_CLASS}>Action</th>
                </tr>
              </thead>
              <tbody id="renewalRows">
                {loading.requirements && !requirements.length ? (
                  <tr>
                    <td colSpan={6} className={EMPTY_CLASS}>
                      Loading renewals…
                    </td>
                  </tr>
                ) : rows.length ? (
                  rows.map((r) => {
                    const latestRenewal = latestRenewalFor(r.id);
                    return (
                      <tr key={r.id} className={ROW_CLASS}>
                        <td className={TD_CLASS}>
                          <strong className="text-[#17191f]">{r.name}</strong>
                        </td>
                        <td className={TD_CLASS}>{formatDate(r.expiryDate)}</td>
                        <td className={TD_CLASS}>
                          {typeof r.daysUntilExpiry === "number"
                            ? r.daysUntilExpiry < 0
                              ? `Expired ${Math.abs(r.daysUntilExpiry)} days ago`
                              : `${r.daysUntilExpiry} days`
                            : "—"}
                        </td>
                        <td className={TD_CLASS}>{r.owner}</td>
                        <td className={TD_CLASS}>
                          <span className={statusClass(r.renewalStatus)}> {r.renewalStatus} </span>
                          {latestRenewal?.newExpiryDate ? (
                            <div className={MUTED_SMALL_CLASS}>
                              New expiry: {formatDate(latestRenewal.newExpiryDate)}
                            </div>
                          ) : null}
                        </td>
                        <td className={TD_CLASS}>
                          <button className={`${BTN_SECONDARY} ${BTN_SM}`} onClick={() => startRenewal(r.id)}>
                            Update
                          </button>
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={6} className={EMPTY_CLASS}>
                      No renewal records match the current filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </>
    );
  };

  const exportCSV = () => {
    const rows = [["Requirement", "Category", "Source", "Status", "Expiry", "Owner"]];
    requirements.forEach((r) => {
      rows.push([
        r.name,
        r.category,
        r.source,
        r.status,
        r.expiryDate,
        r.owner,
      ]);
    });
    const csv = rows.map((row) => row.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "VedaSchool_Compliance_2026-27.csv";
    a.click();
    URL.revokeObjectURL(a.href);
    showToast("CSV exported.");
  };

  return (
    <div className="mx-auto min-h-full w-full max-w-[1680px] bg-[#f5f6fa] px-[18px] pb-8 pt-4 font-[Inter,Segoe_UI,Arial,sans-serif] text-[13px] text-[#17191f] max-[700px]:px-3 max-[700px]:pb-3 max-[700px]:pt-3">
      <Breadcrumbs />
      <div className="mb-[14px] flex items-center gap-3">
        <h1 className="m-0 text-[20px] font-semibold text-gray-900">Compliance</h1>
        <span className="text-[12px] text-[#667085]">School operations</span>
      </div>

      {dataError && (
        <div
          className="mb-3 flex items-center justify-between gap-3 rounded-lg border border-[#e8b7bd] bg-[#fff1f2] px-[14px] py-[10px] text-[12px] text-[#a92d37]"
          role="alert"
        >
          <span>{dataError}</span>
          <button
            type="button"
            className={`${BTN_SECONDARY} ${BTN_SM}`}
            onClick={refreshAll}
            disabled={Object.values(loading).some(Boolean)}
          >
            Retry
          </button>
        </div>
      )}

      <div className="-mx-[18px] mb-[14px] flex gap-6 overflow-x-auto border-b border-[#e3e7ee] px-[18px] max-[700px]:-mx-3 max-[700px]:px-3">
        {["overview", "requirements", "documents", "inspections", "renewals"].map((t) => (
          <button
            key={t}
            type="button"
            className={`cursor-pointer whitespace-nowrap pb-3 text-[13px] transition-colors border-b-2 bg-transparent ${activeTab === t
                ? "border-blue-600 font-semibold text-blue-600"
                : "border-transparent font-medium text-[#667085] hover:text-[#17191f]"
              }`}
            data-tab={t}
            onClick={() => setActiveTab(t)}
          >
            {t.charAt(0).toUpperCase() + t.slice(1)}
          </button>
        ))}
      </div>

      <section className={activeTab === "overview" ? "block" : "hidden"} id="overview">
        {renderOverview()}
      </section>
      <section className={activeTab === "requirements" ? "block" : "hidden"} id="requirements">
        {renderRequirements()}
      </section>
      <section className={activeTab === "documents" ? "block" : "hidden"} id="documents">
        {renderDocuments()}
      </section>
      <section className={activeTab === "inspections" ? "block" : "hidden"} id="inspections">
        {renderInspections()}
      </section>
      <section className={activeTab === "renewals" ? "block" : "hidden"} id="renewals">
        {renderRenewals()}
      </section>

      {/* Overlay */}
      {overlayVisible && (
        <div
          className="fixed inset-0 z-[9998] bg-black/25 backdrop-blur-[1px]"
          onClick={closeDrawers}
        />
      )}

      {/* Requirement Drawer */}
      {drawer === "requirement" && (
        <div
          className={`fixed top-0 right-0 z-[10000] h-full w-[460px] max-w-[94vw] bg-white shadow-[-10px_0_30px_rgba(20,25,35,0.14)] transition-transform duration-200 ease-in-out ${drawerVisible ? "translate-x-0" : "translate-x-full"
            }`}
          id="requirementDrawer"
        >
          <div className="flex h-[68px] items-center justify-between border-b border-[#e3e7ee] px-4 py-[14px]">
            <div>
              <h3 id="requirementDrawerTitle" className="m-0 text-[15px] font-semibold text-gray-900">
                {editingRequirementId ? "Requirement Details" : "Add Custom Requirement"}
              </h3>
              <div className={MUTED_SMALL_CLASS} id="reqSourceLabel">
                {editingRequirementId
                  ? `Source: ${requirements.find((r) => r.id === editingRequirementId)?.source}`
                  : "School-specific requirement"}
              </div>
            </div>
            <button
              className="cursor-pointer border-0 bg-transparent text-[22px] leading-none text-[#667085] hover:text-[#17191f]"
              data-close
              onClick={closeDrawers}
            >
              ×
            </button>
          </div>
          <div className="h-[calc(100%-126px)] overflow-y-auto p-4">
            <div className="grid grid-cols-2 gap-3 max-[900px]:grid-cols-1">
              <div className="col-span-2 max-[900px]:col-span-1">
                <label className={LABEL_CLASS}>Requirement</label>
                <input
                  id="reqName"
                  className={INPUT_CLASS}
                  value={reqForm.name}
                  onChange={(e) => setReqForm({ ...reqForm, name: e.target.value })}
                  disabled={
                    !!editingRequirementId &&
                    requirements.find((r) => r.id === editingRequirementId)?.source !== "Custom"
                  }
                />
              </div>
              <div>
                <label className={LABEL_CLASS}>Category</label>
                <select
                  id="reqEditCategory"
                  className={SELECT_CLASS}
                  value={reqForm.category}
                  onChange={(e) => setReqForm({ ...reqForm, category: e.target.value })}
                  disabled={
                    !!editingRequirementId &&
                    requirements.find((r) => r.id === editingRequirementId)?.source !== "Custom"
                  }
                >
                  <option>Affiliation</option>
                  <option>Safety</option>
                  <option>Health</option>
                  <option>Transport</option>
                  <option>Staff</option>
                  <option>Custom</option>
                </select>
              </div>
              <div>
                <label className={LABEL_CLASS}>Owner</label>
                <input
                  id="reqOwner"
                  className={INPUT_CLASS}
                  placeholder="Responsible role or person"
                  value={reqForm.owner}
                  onChange={(e) => setReqForm({ ...reqForm, owner: e.target.value })}
                />
              </div>
              <div>
                <label className={LABEL_CLASS}>Certificate Number</label>
                <input
                  id="reqCertificate"
                  className={INPUT_CLASS}
                  placeholder="Certificate number"
                  value={reqForm.certificateNumber}
                  onChange={(e) => setReqForm({ ...reqForm, certificateNumber: e.target.value })}
                />
              </div>
              <div>
                <label className={LABEL_CLASS}>Issuing Authority</label>
                <input
                  id="reqAuthority"
                  className={INPUT_CLASS}
                  placeholder="Issuing authority"
                  value={reqForm.issuingAuthority}
                  onChange={(e) => setReqForm({ ...reqForm, issuingAuthority: e.target.value })}
                />
              </div>
              <div>
                <label className={LABEL_CLASS}>Issue Date</label>
                <input
                  id="reqIssueDate"
                  className={INPUT_CLASS}
                  type="date"
                  value={reqForm.issueDate}
                  onChange={(e) => setReqForm({ ...reqForm, issueDate: e.target.value })}
                />
              </div>
              <div>
                <label className={LABEL_CLASS}>Expiry Date</label>
                <input
                  id="reqExpiryDate"
                  className={INPUT_CLASS}
                  type="date"
                  value={reqForm.expiryDate}
                  onChange={(e) => setReqForm({ ...reqForm, expiryDate: e.target.value })}
                />
              </div>
              <div>
                <label className={LABEL_CLASS}>Manual Status</label>
                <select
                  id="reqManualStatus"
                  className={SELECT_CLASS}
                  value={reqForm.overrideStatus}
                  onChange={(e) => setReqForm({ ...reqForm, overrideStatus: e.target.value })}
                >
                  <option value="None">Automatic</option>
                  <option value="Not Applicable">Not Applicable</option>
                </select>
              </div>
              {reqForm.overrideStatus === "Not Applicable" && (
                <div className="col-span-2 max-[900px]:col-span-1">
                  <label className={LABEL_CLASS}>Not Applicable Reason</label>
                  <textarea
                    id="reqOverrideReason"
                    className={TEXTAREA_CLASS}
                    placeholder="Reason for marking this requirement Not Applicable"
                    value={reqForm.overrideReason}
                    onChange={(e) => setReqForm({ ...reqForm, overrideReason: e.target.value })}
                  />
                </div>
              )}
              <div className="col-span-2 max-[900px]:col-span-1">
                <label className={LABEL_CLASS}>Remarks</label>
                <textarea
                  id="reqRemarks"
                  className={TEXTAREA_CLASS}
                  placeholder="Optional remarks"
                  value={reqForm.remarks}
                  onChange={(e) => setReqForm({ ...reqForm, remarks: e.target.value })}
                />
              </div>
            </div>
            <div className="mt-3 rounded-md border border-[#ded7ef] bg-[#faf8ff] p-[10px] text-[12px] text-[#4d3a76]">
              Status is calculated automatically from document presence and expiry date unless marked Not Applicable.
            </div>
          </div>
          <div className="flex h-[58px] items-center gap-2 border-t border-[#e3e7ee] px-4 py-[10px]">
            {editingRequirementId && (
              <button
                type="button"
                className={BTN_DANGER}
                onClick={archiveRequirement}
                disabled={saving}
              >
                Archive
              </button>
            )}
            <button className={BTN_SECONDARY} data-close onClick={closeDrawers}>
              Cancel
            </button>
            <button
              className={`${BTN_PRIMARY} ml-auto`}
              onClick={saveRequirement}
              disabled={saving}
            >
              Save
            </button>
          </div>
        </div>
      )}

      {/* Document Drawer */}
      {drawer === "document" && (
        <div
          className={`fixed top-0 right-0 z-[10000] h-full w-[460px] max-w-[94vw] bg-white shadow-[-10px_0_30px_rgba(20,25,35,0.14)] transition-transform duration-200 ease-in-out ${drawerVisible ? "translate-x-0" : "translate-x-full"
            }`}
          id="documentDrawer"
        >
          <div className="flex h-[68px] items-center justify-between border-b border-[#e3e7ee] px-4 py-[14px]">
            <div>
              <h3 id="documentDrawerTitle" className="m-0 text-[15px] font-semibold text-gray-900">
                {editingDocumentId ? "Replace Document" : "Upload Document"}
              </h3>
              <div className={MUTED_SMALL_CLASS}>Compliance evidence</div>
            </div>
            <button
              className="cursor-pointer border-0 bg-transparent text-[22px] leading-none text-[#667085] hover:text-[#17191f]"
              data-close
              onClick={closeDrawers}
            >
              ×
            </button>
          </div>
          <div className="h-[calc(100%-126px)] overflow-y-auto p-4">
            <div className="grid grid-cols-2 gap-3 max-[900px]:grid-cols-1">
              <div className="col-span-2 max-[900px]:col-span-1">
                <label className={LABEL_CLASS}>Requirement</label>
                <select
                  id="docRequirement"
                  className={SELECT_CLASS}
                  value={docForm.requirementId}
                  onChange={(e) => setDocForm({ ...docForm, requirementId: e.target.value })}
                  disabled={!!editingDocumentId}
                >
                  {(editingDocumentId
                    ? requirements
                    : requirements.filter((r) => r.status !== "Not Applicable")
                  ).map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                  {editingDocumentId &&
                    docForm.requirementId &&
                    !requirements.some(
                      (r) => String(r.id) === String(docForm.requirementId)
                    ) && (
                      <option value={docForm.requirementId}>
                        Current requirement
                      </option>
                    )}
                </select>
              </div>
              <div className="col-span-2 max-[900px]:col-span-1">
                <label className={LABEL_CLASS}>Document File</label>
                <input
                  id="docFile"
                  type="file"
                  className="w-full text-[13px] text-[#17191f] file:mr-3 file:cursor-pointer file:rounded-md file:border file:border-[#cdd4de] file:bg-white file:px-3 file:py-1.5 file:text-[13px] file:font-semibold file:text-[#263142] hover:file:bg-[#f8f9fb]"
                  onChange={handleDocFileChange}
                />
                {editingDocumentId && docForm.originalName && (
                  <div className={`${MUTED_SMALL_CLASS} mt-1.5`}>
                    Current file: {docForm.originalName}
                  </div>
                )}
              </div>
              <div>
                <label className={LABEL_CLASS}>Issue Date</label>
                <input
                  id="docIssueDate"
                  className={INPUT_CLASS}
                  type="date"
                  value={docForm.issueDate}
                  onChange={(e) => setDocForm({ ...docForm, issueDate: e.target.value })}
                />
              </div>
              <div>
                <label className={LABEL_CLASS}>Expiry Date</label>
                <input
                  id="docExpiryDate"
                  className={INPUT_CLASS}
                  type="date"
                  value={docForm.expiryDate}
                  onChange={(e) => setDocForm({ ...docForm, expiryDate: e.target.value })}
                />
              </div>
              <div className="col-span-2 max-[900px]:col-span-1">
                <label className={LABEL_CLASS}>Notes</label>
                <textarea
                  id="docNotes"
                  className={TEXTAREA_CLASS}
                  placeholder="Optional notes"
                  value={docForm.notes}
                  onChange={(e) => setDocForm({ ...docForm, notes: e.target.value })}
                />
              </div>
            </div>
          </div>
          <div className="flex h-[58px] items-center gap-2 border-t border-[#e3e7ee] px-4 py-[10px]">
            <button className={BTN_SECONDARY} data-close onClick={closeDrawers}>
              Cancel
            </button>
            <button
              className={`${BTN_PRIMARY} ml-auto`}
              onClick={saveDocument}
              disabled={saving}
            >
              Save Document
            </button>
          </div>
        </div>
      )}

      {/* Inspection Drawer */}
      {drawer === "inspection" && (
        <div
          className={`fixed top-0 right-0 z-[10000] h-full w-[460px] max-w-[94vw] bg-white shadow-[-10px_0_30px_rgba(20,25,35,0.14)] transition-transform duration-200 ease-in-out ${drawerVisible ? "translate-x-0" : "translate-x-full"
            }`}
          id="inspectionDrawer"
        >
          <div className="flex h-[68px] items-center justify-between border-b border-[#e3e7ee] px-4 py-[14px]">
            <div>
              <h3 id="inspectionDrawerTitle" className="m-0 text-[15px] font-semibold text-gray-900">
                {editingInspectionId ? "Inspection Details" : "Add Inspection"}
              </h3>
              <div className={MUTED_SMALL_CLASS}>Inspection record and corrective action</div>
            </div>
            <button
              className="cursor-pointer border-0 bg-transparent text-[22px] leading-none text-[#667085] hover:text-[#17191f]"
              data-close
              onClick={closeDrawers}
            >
              ×
            </button>
          </div>
          <div className="h-[calc(100%-126px)] overflow-y-auto p-4">
            <div className="grid grid-cols-2 gap-3 max-[900px]:grid-cols-1">
              <div>
                <label className={LABEL_CLASS}>Inspection Date</label>
                <input
                  id="inspDate"
                  className={INPUT_CLASS}
                  type="date"
                  value={inspForm.inspectionDate}
                  onChange={(e) => setInspForm({ ...inspForm, inspectionDate: e.target.value })}
                />
              </div>
              <div>
                <label className={LABEL_CLASS}>Type</label>
                <input
                  id="inspType"
                  className={INPUT_CLASS}
                  placeholder="e.g. Fire Safety"
                  value={inspForm.type}
                  onChange={(e) => setInspForm({ ...inspForm, type: e.target.value })}
                />
              </div>
              <div className="col-span-2 max-[900px]:col-span-1">
                <label className={LABEL_CLASS}>Authority</label>
                <input
                  id="inspAuthority"
                  className={INPUT_CLASS}
                  placeholder="Inspecting authority"
                  value={inspForm.authority}
                  onChange={(e) => setInspForm({ ...inspForm, authority: e.target.value })}
                />
              </div>
              <div>
                <label className={LABEL_CLASS}>Result</label>
                <select
                  id="inspResult"
                  className={SELECT_CLASS}
                  value={inspForm.result}
                  onChange={(e) => setInspForm({ ...inspForm, result: e.target.value })}
                >
                  <option>Passed</option>
                  <option>Action Required</option>
                  <option>Pending</option>
                </select>
              </div>
              <div>
                <label className={LABEL_CLASS}>Due Date</label>
                <input
                  id="inspDueDate"
                  className={INPUT_CLASS}
                  type="date"
                  value={inspForm.dueDate}
                  onChange={(e) => setInspForm({ ...inspForm, dueDate: e.target.value })}
                />
              </div>
              <div className="col-span-2 max-[900px]:col-span-1">
                <label className={LABEL_CLASS}>Requirement (optional)</label>
                <select
                  id="inspRequirement"
                  className={SELECT_CLASS}
                  value={inspForm.requirementId || ""}
                  onChange={(e) => setInspForm({ ...inspForm, requirementId: e.target.value })}
                >
                  <option value="">No linked requirement</option>
                  {requirements.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="col-span-2 max-[900px]:col-span-1">
                <label className={LABEL_CLASS}>Findings</label>
                <textarea
                  id="inspFindings"
                  className={TEXTAREA_CLASS}
                  placeholder="Inspection findings"
                  value={inspForm.findings}
                  onChange={(e) => setInspForm({ ...inspForm, findings: e.target.value })}
                />
              </div>
              <div className="col-span-2 max-[900px]:col-span-1">
                <label className={LABEL_CLASS}>Corrective Action</label>
                <textarea
                  id="inspCorrective"
                  className={TEXTAREA_CLASS}
                  placeholder="Required corrective action"
                  value={inspForm.correctiveAction}
                  onChange={(e) => setInspForm({ ...inspForm, correctiveAction: e.target.value })}
                />
              </div>
              <div className="col-span-2 max-[900px]:col-span-1">
                <label className={LABEL_CLASS}>Action Status</label>
                <select
                  id="inspActionStatus"
                  className={SELECT_CLASS}
                  value={inspForm.actionStatus}
                  onChange={(e) => setInspForm({ ...inspForm, actionStatus: e.target.value })}
                >
                  <option>Not Required</option>
                  <option>Open</option>
                  <option>In Progress</option>
                  <option>Completed</option>
                </select>
              </div>
            </div>
          </div>
          <div className="flex h-[58px] items-center gap-2 border-t border-[#e3e7ee] px-4 py-[10px]">
            {editingInspectionId && (
              <button
                type="button"
                className={BTN_DANGER}
                onClick={archiveInspection}
                disabled={saving}
              >
                Archive
              </button>
            )}
            <button className={BTN_SECONDARY} data-close onClick={closeDrawers}>
              Cancel
            </button>
            <button
              className={`${BTN_PRIMARY} ml-auto`}
              onClick={saveInspection}
              disabled={saving}
            >
              Save Inspection
            </button>
          </div>
        </div>
      )}

      {/* Renewal Drawer */}
      {drawer === "renewal" && (
        <div
          className={`fixed top-0 right-0 z-[10000] h-full w-[460px] max-w-[94vw] bg-white shadow-[-10px_0_30px_rgba(20,25,35,0.14)] transition-transform duration-200 ease-in-out ${drawerVisible ? "translate-x-0" : "translate-x-full"
            }`}
          id="renewalDrawer"
        >
          <div className="flex h-[68px] items-center justify-between border-b border-[#e3e7ee] px-4 py-[14px]">
            <div>
              <h3 className="m-0 text-[15px] font-semibold text-gray-900">
                {renewalMode === "create" ? "Start Renewal Cycle" : "Update Renewal"}
              </h3>
              <div className={MUTED_SMALL_CLASS} id="renewalReqName">
                {requirements.find((r) => r.id === editingRenewalId)?.name}
              </div>
            </div>
            <button
              className="cursor-pointer border-0 bg-transparent text-[22px] leading-none text-[#667085] hover:text-[#17191f]"
              data-close
              onClick={closeDrawers}
            >
              ×
            </button>
          </div>
          <div className="h-[calc(100%-126px)] overflow-y-auto p-4">
            <div className="grid grid-cols-2 gap-3 max-[900px]:grid-cols-1">
              <div className="col-span-2 max-[900px]:col-span-1">
                <label className={LABEL_CLASS}>Renewal Status</label>
                <select
                  id="renewalEditStatus"
                  className={SELECT_CLASS}
                  value={renewalForm.status}
                  onChange={(e) => setRenewalForm({ ...renewalForm, status: e.target.value })}
                  disabled={renewalLoading}
                >
                  <option>Not Started</option>
                  <option>In Progress</option>
                  <option>Submitted</option>
                  <option>Renewed</option>
                </select>
              </div>
              <div>
                <label className={LABEL_CLASS}>New Expiry Date</label>
                <input
                  id="renewalNewExpiry"
                  className={INPUT_CLASS}
                  type="date"
                  value={renewalForm.newExpiryDate || ""}
                  onChange={(e) => setRenewalForm({ ...renewalForm, newExpiryDate: e.target.value })}
                  disabled={renewalLoading}
                />
              </div>
              <div className="col-span-2 max-[900px]:col-span-1">
                <label className={LABEL_CLASS}>Notes</label>
                <textarea
                  id="renewalNotes"
                  className={TEXTAREA_CLASS}
                  placeholder="Renewal notes"
                  value={renewalForm.notes || ""}
                  onChange={(e) => setRenewalForm({ ...renewalForm, notes: e.target.value })}
                  disabled={renewalLoading}
                />
              </div>
              <div className="col-span-2 max-[900px]:col-span-1">
                <label className={LABEL_CLASS}>Renewal History</label>
                {renewalLoading ? (
                  <div className={MUTED_SMALL_CLASS}>Loading renewal history…</div>
                ) : renewalHistory.length ? (
                  renewalHistory.map((renewal) => (
                    <div
                      className="grid grid-cols-[180px_1fr] border-t border-[#edf0f4] first:border-t-0 py-[9px]"
                      key={renewal.id}
                    >
                      <div>
                        <span className={statusClass(renewal.status)}> {renewal.status} </span>
                      </div>
                      <div>
                        <div className="text-[12px]">
                          Previous expiry: {formatDate(renewal.previousExpiryDate)}
                        </div>
                        <div className="text-[12px]">
                          New expiry: {formatDate(renewal.newExpiryDate)}
                        </div>
                        {renewal.notes && (
                          <div className={MUTED_SMALL_CLASS}>{renewal.notes}</div>
                        )}
                      </div>
                    </div>
                  ))
                ) : (
                  <div className={MUTED_SMALL_CLASS}>No renewal history yet.</div>
                )}
              </div>
            </div>
            {renewalMode === "create" &&
              !renewalLoading &&
              renewalHistory.some((renewal) => renewal.status === "Renewed") && (
                <div className="mt-3 rounded-md border border-[#ded7ef] bg-[#faf8ff] p-[10px] text-[12px] text-[#4d3a76]">
                  Completed renewals are audit history and cannot be reopened. Saving starts a new renewal cycle.
                </div>
              )}
          </div>
          <div className="flex h-[58px] items-center gap-2 border-t border-[#e3e7ee] px-4 py-[10px]">
            {renewalMode === "update" && editingRenewalRecordId && (
              <button
                type="button"
                className={BTN_DANGER}
                onClick={deleteRenewalCycle}
                disabled={saving || renewalLoading}
              >
                Delete Cycle
              </button>
            )}
            <button className={BTN_SECONDARY} data-close onClick={closeDrawers}>
              Cancel
            </button>
            <button
              className={`${BTN_PRIMARY} ml-auto`}
              onClick={saveRenewal}
              disabled={saving || renewalLoading}
            >
              Save Renewal
            </button>
          </div>
        </div>
      )}

      {/* Toast */}
      {toastMsg && (
        <div
          className="fixed bottom-5 right-5 z-[10001] rounded-md bg-[#20242c] px-[14px] py-[11px] text-[13px] text-white shadow-lg"
          id="toast"
        >
          {toastMsg}
        </div>
      )}
    </div>
  );
};

export { AdminCompliance as CompliancePage };
export default AdminCompliance;

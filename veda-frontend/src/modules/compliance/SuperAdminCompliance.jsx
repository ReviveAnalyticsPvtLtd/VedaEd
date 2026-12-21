import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { superAdminComplianceAPI } from "./api";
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

const RULE_SOURCES = ["Common", "Board", "State", "Facility"];
const RULE_CATEGORIES = ["Affiliation", "Safety", "Health", "Transport", "Staff"];
const RULE_FREQUENCIES = ["Annual", "2 Years", "3 Years", "5 Years", "Not Fixed"];
const RULE_STATUSES = ["Active", "Inactive", "Draft"];

const APP_SCOPES = ["All Schools", "Board", "State", "Facility"];
const BOARDS = ["All", "CBSE", "ICSE", "State Board"];
const STATES = ["All", "Madhya Pradesh", "Maharashtra", "Karnataka", "Delhi"];
const SCHOOL_TYPES = ["All", "Private", "Government", "International"];
const FACILITIES = ["None", "Transport", "Hostel", "Science Lab", "Canteen"];

const TABS = [
  { id: "rules", label: "Rules" },
  { id: "applicability", label: "Applicability" },
  { id: "templates", label: "Templates" },
];

const apiErrorMessage = (error) =>
  error?.response?.data?.message ||
  (typeof error?.message === "string" && error.message.trim()
    ? error.message
    : "Something went wrong. Please try again.");

// Super Admin-specific theme constants (shared values come from ./constants).
const INPUT_CLASS =
  "h-9 w-full rounded-md border border-[#d5dbe5] bg-white px-[10px] text-[#17191f] outline-none placeholder:text-[#9ba3b0] focus:border-[#a98fe6] focus:shadow-[0_0_0_2px_#f1ecfb]";
const TEXTAREA_CLASS =
  "min-h-[86px] w-full resize-y rounded-md border border-[#d5dbe5] bg-white px-[10px] pt-[9px] text-[#17191f] outline-none placeholder:text-[#9ba3b0] focus:border-[#a98fe6] focus:shadow-[0_0_0_2px_#f1ecfb]";
const BTN_BASE =
  "inline-flex h-9 cursor-pointer items-center justify-center rounded-md border px-[13px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-[0.48]";
const BTN_SECONDARY = `${BTN_BASE} border-[#cdd4de] bg-white text-[#263142] hover:bg-[#f8f9fb]`;
const BTN_PRIMARY = `${BTN_BASE} border-[#7651c9] bg-[#7651c9] text-white hover:bg-[#6542b7]`;
const DRAWER_GRID_CLASS = "grid grid-cols-2 gap-3 max-[900px]:grid-cols-1";
const FULL_CLASS = "col-span-2 max-[900px]:col-span-1";
const CHECKS_CLASS = "grid grid-cols-2 gap-2 max-[700px]:grid-cols-1";
const CHECK_CLASS =
  "mb-0 flex items-center gap-2 rounded-md border border-[#e3e7ee] px-[10px] py-[9px]";
const CARD_CLASS = "mb-3 rounded-lg border border-[#e3e7ee] bg-white";
const TABLE_WRAP_CLASS = "overflow-auto";
const TH_CLASS =
  "whitespace-nowrap border-b border-[#e3e7ee] bg-[#fafbfc] px-[10px] py-[9px] text-left text-[11px] [font-weight:650] text-[#505969]";
const TD_CLASS = "border-b border-[#edf0f4] p-[10px] align-middle";
const STATUS_BASE =
  "inline-flex items-center whitespace-nowrap rounded-[14px] px-2 py-1 text-[11px] [font-weight:650]";

const statusClass = (status) =>
  status === "Active"
    ? "bg-[#edf7f2] text-[#176b4f]"
    : status === "Draft"
    ? "bg-[#f1f3f6] text-[#5e6775]"
    : "bg-[#fff1f2] text-[#a92d37]";

const ruleAppliesText = (rule) => {
  if (rule.scope === "All Schools") return "All schools";
  if (rule.scope === "Board") return `${rule.board} schools`;
  if (rule.scope === "State") return rule.state;
  if (rule.scope === "Facility") return `Facility: ${rule.facility}`;
  return rule.scope;
};

const blankRuleForm = () => ({
  name: "",
  source: "Common",
  category: "Safety",
  renewal: "Yes",
  frequency: "Annual",
  description: "",
});

const blankApplicabilityForm = () => ({
  scope: "All Schools",
  board: "All",
  state: "All",
  schoolType: "All",
  facility: "None",
});

const blankTemplateForm = () => ({
  name: "",
  board: "All",
  schoolType: "All",
  ruleIds: [],
});

function Drawer({ open, title, subtitle, onClose, footer, children }) {
  return (
    <div
      className={`fixed right-0 top-0 z-[10000] h-full w-[460px] max-w-[94vw] bg-white shadow-[-10px_0_30px_rgba(20,25,35,0.14)] transition-[transform,visibility] duration-[180ms] ease-in-out ${
        open
          ? "visible translate-x-0 pointer-events-auto"
          : "invisible translate-x-full pointer-events-none"
      }`}
      aria-hidden={!open}
    >
      <div className="flex h-[68px] items-center justify-between border-b border-[#e3e7ee] px-4 py-[14px]">
        <div>
          <h3 className="m-0 text-[15px]">{title}</h3>
          <div className={MUTED_SMALL_CLASS}>{subtitle}</div>
        </div>
        <button
          type="button"
          className="cursor-pointer border-0 bg-transparent text-[22px] leading-none text-[#667085]"
          onClick={onClose}
          aria-label="Close"
        >
          ×
        </button>
      </div>
      <div className="h-[calc(100%_-_126px)] overflow-auto p-4">{children}</div>
      <div className="flex h-[58px] items-center gap-2 border-t border-[#e3e7ee] px-4 py-[10px]">
        {footer}
      </div>
    </div>
  );
}

export default function SuperAdminCompliance() {
  const [state, setState] = useState({ rules: [], templates: [] });
  const [meta, setMeta] = useState({ states: STATES });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [saving, setSaving] = useState(false);
  const [activeTab, setActiveTab] = useState("rules");

  const [ruleSearch, setRuleSearch] = useState("");
  const [ruleSourceFilter, setRuleSourceFilter] = useState("All");
  const [ruleCategoryFilter, setRuleCategoryFilter] = useState("All");
  const [ruleStatusFilter, setRuleStatusFilter] = useState("All");

  const [appSearch, setAppSearch] = useState("");
  const [appScopeFilter, setAppScopeFilter] = useState("All");

  const [templateSearch, setTemplateSearch] = useState("");
  const [templateStatusFilter, setTemplateStatusFilter] = useState("All");

  const [ruleDrawerOpen, setRuleDrawerOpen] = useState(false);
  const [editingRuleId, setEditingRuleId] = useState(null);
  const [ruleForm, setRuleForm] = useState(blankRuleForm);

  const [appDrawerOpen, setAppDrawerOpen] = useState(false);
  const [editingAppRuleId, setEditingAppRuleId] = useState(null);
  const [appRuleName, setAppRuleName] = useState("");
  const [appForm, setAppForm] = useState(blankApplicabilityForm);

  const [templateDrawerOpen, setTemplateDrawerOpen] = useState(false);
  const [editingTemplateId, setEditingTemplateId] = useState(null);
  const [templateForm, setTemplateForm] = useState(blankTemplateForm);

  const [toast, setToast] = useState("");
  const toastTimer = useRef(null);

  const notify = useCallback((message) => {
    setToast(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 1700);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    };
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const [rules, templates, metaResponse] = await Promise.all([
        superAdminComplianceAPI.listAllRules(),
        superAdminComplianceAPI.listAllTemplates(),
        superAdminComplianceAPI.getMeta().catch(() => null),
      ]);
      setState({ rules, templates });
      if (Array.isArray(metaResponse?.data?.states)) {
        setMeta((prev) => ({ ...prev, states: metaResponse.data.states }));
      }
    } catch (error) {
      setLoadError(apiErrorMessage(error));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const closeDrawers = useCallback(() => {
    setRuleDrawerOpen(false);
    setAppDrawerOpen(false);
    setTemplateDrawerOpen(false);
  }, []);

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === "Escape") closeDrawers();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [closeDrawers]);

  const filteredRules = useMemo(() => {
    const query = ruleSearch.trim().toLowerCase();
    return state.rules.filter(
      (rule) =>
        (!query || rule.name.toLowerCase().includes(query)) &&
        (ruleSourceFilter === "All" || rule.source === ruleSourceFilter) &&
        (ruleCategoryFilter === "All" || rule.category === ruleCategoryFilter) &&
        (ruleStatusFilter === "All" || rule.status === ruleStatusFilter)
    );
  }, [state.rules, ruleSearch, ruleSourceFilter, ruleCategoryFilter, ruleStatusFilter]);

  const ruleSummary = useMemo(() => {
    const active = state.rules.filter((rule) => rule.status === "Active").length;
    const draft = state.rules.filter((rule) => rule.status === "Draft").length;
    return { total: state.rules.length, active, draft };
  }, [state.rules]);

  const filteredApplicability = useMemo(() => {
    const query = appSearch.trim().toLowerCase();
    return state.rules.filter(
      (rule) =>
        (!query || rule.name.toLowerCase().includes(query)) &&
        (appScopeFilter === "All" || rule.scope === appScopeFilter)
    );
  }, [state.rules, appSearch, appScopeFilter]);

  const filteredTemplates = useMemo(() => {
    const query = templateSearch.trim().toLowerCase();
    return state.templates.filter(
      (template) =>
        (!query || template.name.toLowerCase().includes(query)) &&
        (templateStatusFilter === "All" || template.status === templateStatusFilter)
    );
  }, [state.templates, templateSearch, templateStatusFilter]);

  const templateRuleChoices = useMemo(
    () =>
      state.rules.filter(
        (rule) =>
          rule.status !== "Inactive" ||
          templateForm.ruleIds.includes(rule.id)
      ),
    [state.rules, templateForm.ruleIds]
  );

  const stateOptions = meta.states?.length ? meta.states : STATES;

  const openAddRule = () => {
    setEditingRuleId(null);
    setRuleForm(blankRuleForm());
    setRuleDrawerOpen(true);
  };

  const openEditRule = (rule) => {
    setEditingRuleId(rule.id);
    setRuleForm({
      name: rule.name,
      source: rule.source,
      category: rule.category,
      renewal: rule.renewal,
      frequency: rule.frequency,
      description: rule.description || "",
    });
    setRuleDrawerOpen(true);
  };

  const saveRule = async () => {
    const name = ruleForm.name.trim();
    if (!name) {
      notify("Requirement name is required.");
      return;
    }

    const payload = {
      name,
      source: ruleForm.source,
      category: ruleForm.category,
      renewal: ruleForm.renewal,
      frequency: ruleForm.frequency,
      description: ruleForm.description.trim(),
    };

    setSaving(true);
    try {
      if (editingRuleId) {
        const response = await superAdminComplianceAPI.updateRule(
          editingRuleId,
          payload
        );
        const updatedRule = response.data;
        setState((prev) => ({
          ...prev,
          rules: prev.rules.map((rule) =>
            rule.id === editingRuleId ? updatedRule : rule
          ),
        }));
      } else {
        const response = await superAdminComplianceAPI.createRule(payload);
        setState((prev) => ({
          ...prev,
          rules: [...prev.rules, response.data],
        }));
      }

      setRuleDrawerOpen(false);
      notify("Rule saved.");
    } catch (error) {
      notify(apiErrorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const toggleRule = async (ruleId) => {
    const current = state.rules.find((rule) => rule.id === ruleId);
    if (!current || saving) return;
    const nextStatus = current.status === "Active" ? "Inactive" : "Active";

    setSaving(true);
    try {
      const response = await superAdminComplianceAPI.updateRuleStatus(
        ruleId,
        nextStatus
      );
      const updatedRule = response.data;
      setState((prev) => ({
        ...prev,
        rules: prev.rules.map((rule) =>
          rule.id === ruleId ? updatedRule : rule
        ),
      }));

      const affectedTemplates =
        response.meta?.activeTemplatesUsingRule || 0;
      notify(
        nextStatus === "Inactive" && affectedTemplates
          ? `Rule deactivated. ${affectedTemplates} active template${
              affectedTemplates === 1 ? "" : "s"
            } now need attention.`
          : `Rule ${nextStatus.toLowerCase()}.`
      );
    } catch (error) {
      notify(apiErrorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const openApplicability = (rule) => {
    setEditingAppRuleId(rule.id);
    setAppRuleName(rule.name);
    setAppForm({
      scope: rule.scope,
      board: rule.board,
      state: rule.state,
      schoolType: rule.schoolType,
      facility: rule.facility,
    });
    setAppDrawerOpen(true);
  };

  const saveApplicability = async () => {
    if (!editingAppRuleId || saving) return;

    setSaving(true);
    try {
      const response = await superAdminComplianceAPI.updateApplicability(
        editingAppRuleId,
        appForm
      );
      const updated = response.data;
      setState((prev) => ({
        ...prev,
        rules: prev.rules.map((rule) =>
          rule.id === editingAppRuleId
            ? {
                ...rule,
                ...updated,
                applicability: updated.applicability || rule.applicability,
              }
            : rule
        ),
      }));
      setAppDrawerOpen(false);
      notify("Applicability saved.");
    } catch (error) {
      notify(apiErrorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const openAddTemplate = () => {
    setEditingTemplateId(null);
    setTemplateForm(blankTemplateForm());
    setTemplateDrawerOpen(true);
  };

  const openEditTemplate = (template) => {
    setEditingTemplateId(template.id);
    setTemplateForm({
      name: template.name,
      board: template.board,
      schoolType: template.schoolType,
      ruleIds: [...template.ruleIds],
    });
    setTemplateDrawerOpen(true);
  };

  const toggleTemplateRule = (ruleId, checked) => {
    setTemplateForm((prev) => ({
      ...prev,
      ruleIds: checked
        ? [...prev.ruleIds, ruleId]
        : prev.ruleIds.filter((id) => id !== ruleId),
    }));
  };

  const saveTemplate = async () => {
    const name = templateForm.name.trim();
    if (!name) {
      notify("Template name is required.");
      return;
    }
    if (!templateForm.ruleIds.length) {
      notify("Select at least one rule.");
      return;
    }

    const payload = {
      name,
      board: templateForm.board,
      schoolType: templateForm.schoolType,
      ruleIds: templateForm.ruleIds,
    };

    setSaving(true);
    try {
      if (editingTemplateId) {
        const response = await superAdminComplianceAPI.updateTemplate(
          editingTemplateId,
          payload
        );
        const updatedTemplate = response.data;
        setState((prev) => ({
          ...prev,
          templates: prev.templates.map((template) =>
            template.id === editingTemplateId ? updatedTemplate : template
          ),
        }));
      } else {
        const response = await superAdminComplianceAPI.createTemplate(payload);
        setState((prev) => ({
          ...prev,
          templates: [...prev.templates, response.data],
        }));
      }

      setTemplateDrawerOpen(false);
      notify("Template saved.");
    } catch (error) {
      notify(apiErrorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const toggleTemplate = async (templateId) => {
    const current = state.templates.find((template) => template.id === templateId);
    if (!current || saving) return;
    const nextStatus = current.status === "Active" ? "Inactive" : "Active";

    setSaving(true);
    try {
      const response = await superAdminComplianceAPI.updateTemplateStatus(
        templateId,
        nextStatus
      );
      const updatedTemplate = response.data;
      setState((prev) => ({
        ...prev,
        templates: prev.templates.map((template) =>
          template.id === templateId ? updatedTemplate : template
        ),
      }));
      notify(`Template ${nextStatus.toLowerCase()}.`);
    } catch (error) {
      notify(apiErrorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto min-h-full w-full max-w-[1680px] bg-[#f5f6fa] px-[18px] pb-8 pt-4 font-[Inter,Segoe_UI,Arial,sans-serif] text-[13px] text-[#17191f] max-[700px]:px-3 max-[700px]:pb-3 max-[700px]:pt-3">
      <Breadcrumbs />
      <div className="mb-[14px] flex items-center gap-3">
        <h1 className="m-0 text-[20px] [font-weight:650]">Compliance Rules</h1>
        <span className="text-[12px] text-[#667085]">Platform governance</span>
      </div>

      {loadError ? (
        <div
          className="mb-3 flex items-center justify-between gap-3 rounded-lg border border-[#e8b7bd] bg-[#fff1f2] px-[14px] py-[10px] text-[12px] text-[#a92d37]"
          role="alert"
        >
          <span>{loadError}</span>
          <button
            type="button"
            className={`${BTN_SECONDARY} ${BTN_SM}`}
            onClick={loadData}
          >
            Retry
          </button>
        </div>
      ) : loading ? (
        <div
          className="mb-3 flex items-center justify-between gap-3 rounded-lg border border-[#e3e7ee] bg-white px-[14px] py-[10px] text-[12px] text-[#667085]"
          role="status"
        >
          Loading compliance data…
        </div>
      ) : null}

      <div
        className="-mx-[18px] mb-[14px] flex gap-6 overflow-auto border-b border-[#e3e7ee] px-[18px] max-[700px]:-mx-3 max-[700px]:mb-3 max-[700px]:px-3"
        role="tablist"
        aria-label="Compliance sections"
      >
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            className={`cursor-pointer whitespace-nowrap border-0 bg-transparent px-0 pb-3 font-medium ${
              activeTab === tab.id
                ? "border-b-2 border-[#7651c9] text-[#7651c9] [font-weight:650]"
                : "text-[#667085]"
            }`}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <section className={activeTab === "rules" ? "block" : "hidden"}>
        <div className={CARD_CLASS}>
          <div className="p-[14px]">
            <div className="flex flex-wrap items-end gap-2">
              <div className={FIELD_GROW_CLASS}>
                <label htmlFor="ruleSearch" className={LABEL_CLASS}>
                  Search
                </label>
                <input
                  id="ruleSearch"
                  className={INPUT_CLASS}
                  placeholder="Search requirement"
                  value={ruleSearch}
                  onChange={(event) => setRuleSearch(event.target.value)}
                />
              </div>
              <div className={FIELD_CLASS}>
                <label htmlFor="ruleSourceFilter" className={LABEL_CLASS}>
                  Source
                </label>
                <select
                  id="ruleSourceFilter"
                  className={INPUT_CLASS}
                  value={ruleSourceFilter}
                  onChange={(event) => setRuleSourceFilter(event.target.value)}
                >
                  <option value="All">All</option>
                  {RULE_SOURCES.map((source) => (
                    <option key={source} value={source}>
                      {source}
                    </option>
                  ))}
                </select>
              </div>
              <div className={FIELD_CLASS}>
                <label htmlFor="ruleCategoryFilter" className={LABEL_CLASS}>
                  Category
                </label>
                <select
                  id="ruleCategoryFilter"
                  className={INPUT_CLASS}
                  value={ruleCategoryFilter}
                  onChange={(event) => setRuleCategoryFilter(event.target.value)}
                >
                  <option value="All">All</option>
                  {RULE_CATEGORIES.map((category) => (
                    <option key={category} value={category}>
                      {category}
                    </option>
                  ))}
                </select>
              </div>
              <div className={FIELD_CLASS}>
                <label htmlFor="ruleStatusFilter" className={LABEL_CLASS}>
                  Status
                </label>
                <select
                  id="ruleStatusFilter"
                  className={INPUT_CLASS}
                  value={ruleStatusFilter}
                  onChange={(event) => setRuleStatusFilter(event.target.value)}
                >
                  <option value="All">All</option>
                  {RULE_STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {status}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                className={`${BTN_PRIMARY} ml-auto`}
                onClick={openAddRule}
              >
                + Add Rule
              </button>
            </div>
          </div>
        </div>

        <div className={CARD_CLASS}>
          <div className={CARD_HEAD_CLASS}>
            <h2 className="m-0 text-[14px] [font-weight:650]">Rule Library</h2>
            <div className="flex flex-wrap gap-[26px]">
              <div className="flex items-baseline gap-[7px]">
                <strong className="text-[18px] font-bold">
                  {ruleSummary.total}
                </strong>
                <span className="text-[12px] text-[#667085]">Total</span>
              </div>
              <div className="flex items-baseline gap-[7px]">
                <strong className="text-[18px] font-bold">
                  {ruleSummary.active}
                </strong>
                <span className="text-[12px] text-[#667085]">Active</span>
              </div>
              <div className="flex items-baseline gap-[7px]">
                <strong className="text-[18px] font-bold">
                  {ruleSummary.draft}
                </strong>
                <span className="text-[12px] text-[#667085]">Draft</span>
              </div>
            </div>
          </div>
          <div className={TABLE_WRAP_CLASS}>
            <table className={TABLE_CLASS}>
              <thead>
                <tr>
                  <th className={TH_CLASS}>Requirement</th>
                  <th className={TH_CLASS}>Source</th>
                  <th className={TH_CLASS}>Category</th>
                  <th className={TH_CLASS}>Applies To</th>
                  <th className={TH_CLASS}>Renewal</th>
                  <th className={TH_CLASS}>Status</th>
                  <th className={TH_CLASS}>Action</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={7} className={EMPTY_CLASS}>
                      Loading rules…
                    </td>
                  </tr>
                ) : filteredRules.length ? (
                  filteredRules.map((rule) => (
                    <tr key={rule.id} className={ROW_CLASS}>
                      <td className={TD_CLASS}>
                        <strong>{rule.name}</strong>
                        <div className={MUTED_SMALL_CLASS}>
                          {rule.description || ""}
                        </div>
                      </td>
                      <td className={TD_CLASS}>{rule.source}</td>
                      <td className={TD_CLASS}>{rule.category}</td>
                      <td className={TD_CLASS}>{ruleAppliesText(rule)}</td>
                      <td className={TD_CLASS}>
                        {rule.renewal}
                        {rule.renewal === "Yes" ? ` · ${rule.frequency}` : ""}
                      </td>
                      <td className={TD_CLASS}>
                        <span
                          className={`${STATUS_BASE} ${statusClass(rule.status)}`}
                        >
                          {rule.status}
                        </span>
                      </td>
                      <td className={TD_CLASS}>
                        <div className="flex flex-wrap gap-[6px]">
                          <button
                            type="button"
                            className={`${BTN_SECONDARY} ${BTN_SM}`}
                            onClick={() => openEditRule(rule)}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className={`${BTN_SECONDARY} ${BTN_SM}`}
                            onClick={() => toggleRule(rule.id)}
                            disabled={saving}
                          >
                            {rule.status === "Active" ? "Deactivate" : "Activate"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={7} className={EMPTY_CLASS}>
                      No rules match the current filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className={activeTab === "applicability" ? "block" : "hidden"}>
        <div className={CARD_CLASS}>
          <div className={CARD_HEAD_CLASS}>
            <h2 className="m-0 text-[14px] [font-weight:650]">
              Rule Applicability
            </h2>
            <span className="text-[12px] text-[#667085]">
              Define where each rule is used
            </span>
          </div>
          <div className="p-[14px]">
            <div className="flex flex-wrap items-end gap-2">
              <div className={FIELD_GROW_CLASS}>
                <label htmlFor="appSearch" className={LABEL_CLASS}>
                  Search
                </label>
                <input
                  id="appSearch"
                  className={INPUT_CLASS}
                  placeholder="Search rule"
                  value={appSearch}
                  onChange={(event) => setAppSearch(event.target.value)}
                />
              </div>
              <div className={FIELD_CLASS}>
                <label htmlFor="appScopeFilter" className={LABEL_CLASS}>
                  Scope
                </label>
                <select
                  id="appScopeFilter"
                  className={INPUT_CLASS}
                  value={appScopeFilter}
                  onChange={(event) => setAppScopeFilter(event.target.value)}
                >
                  <option value="All">All</option>
                  {APP_SCOPES.map((scope) => (
                    <option key={scope} value={scope}>
                      {scope}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
          <div className={TABLE_WRAP_CLASS}>
            <table className={TABLE_CLASS}>
              <thead>
                <tr>
                  <th className={TH_CLASS}>Requirement</th>
                  <th className={TH_CLASS}>Scope</th>
                  <th className={TH_CLASS}>Board</th>
                  <th className={TH_CLASS}>State</th>
                  <th className={TH_CLASS}>School Type</th>
                  <th className={TH_CLASS}>Facility</th>
                  <th className={TH_CLASS}>Action</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={7} className={EMPTY_CLASS}>
                      Loading applicability…
                    </td>
                  </tr>
                ) : filteredApplicability.length ? (
                  filteredApplicability.map((rule) => (
                    <tr key={rule.id} className={ROW_CLASS}>
                      <td className={TD_CLASS}>
                        <strong>{rule.name}</strong>
                      </td>
                      <td className={TD_CLASS}>{rule.scope}</td>
                      <td className={TD_CLASS}>{rule.board}</td>
                      <td className={TD_CLASS}>{rule.state}</td>
                      <td className={TD_CLASS}>{rule.schoolType}</td>
                      <td className={TD_CLASS}>{rule.facility}</td>
                      <td className={TD_CLASS}>
                        <button
                          type="button"
                          className={`${BTN_SECONDARY} ${BTN_SM}`}
                          onClick={() => openApplicability(rule)}
                        >
                          Edit
                        </button>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={7} className={EMPTY_CLASS}>
                      No applicability records found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className={activeTab === "templates" ? "block" : "hidden"}>
        <div className={CARD_CLASS}>
          <div className="p-[14px]">
            <div className="flex flex-wrap items-end gap-2">
              <div className={FIELD_GROW_CLASS}>
                <label htmlFor="templateSearch" className={LABEL_CLASS}>
                  Search
                </label>
                <input
                  id="templateSearch"
                  className={INPUT_CLASS}
                  placeholder="Search template"
                  value={templateSearch}
                  onChange={(event) => setTemplateSearch(event.target.value)}
                />
              </div>
              <div className={FIELD_CLASS}>
                <label htmlFor="templateStatusFilter" className={LABEL_CLASS}>
                  Status
                </label>
                <select
                  id="templateStatusFilter"
                  className={INPUT_CLASS}
                  value={templateStatusFilter}
                  onChange={(event) => setTemplateStatusFilter(event.target.value)}
                >
                  <option value="All">All</option>
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                </select>
              </div>
              <button
                type="button"
                className={`${BTN_PRIMARY} ml-auto`}
                onClick={openAddTemplate}
              >
                + Add Template
              </button>
            </div>
          </div>
        </div>

        <div className={CARD_CLASS}>
          <div className={CARD_HEAD_CLASS}>
            <h2 className="m-0 text-[14px] [font-weight:650]">Templates</h2>
            <span className="text-[12px] text-[#667085]">
              Reusable compliance sets
            </span>
          </div>
          <div className={TABLE_WRAP_CLASS}>
            <table className={TABLE_CLASS}>
              <thead>
                <tr>
                  <th className={TH_CLASS}>Template</th>
                  <th className={TH_CLASS}>Board</th>
                  <th className={TH_CLASS}>School Type</th>
                  <th className={TH_CLASS}>Rules</th>
                  <th className={TH_CLASS}>Status</th>
                  <th className={TH_CLASS}>Updated</th>
                  <th className={TH_CLASS}>Action</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={7} className={EMPTY_CLASS}>
                      Loading templates…
                    </td>
                  </tr>
                ) : filteredTemplates.length ? (
                  filteredTemplates.map((template) => (
                    <tr key={template.id} className={ROW_CLASS}>
                      <td className={TD_CLASS}>
                        <strong>{template.name}</strong>
                      </td>
                      <td className={TD_CLASS}>{template.board}</td>
                      <td className={TD_CLASS}>{template.schoolType}</td>
                      <td className={TD_CLASS}>{template.ruleIds.length}</td>
                      <td className={TD_CLASS}>
                        <span
                          className={`${STATUS_BASE} ${statusClass(
                            template.status
                          )}`}
                        >
                          {template.status}
                        </span>
                      </td>
                      <td className={TD_CLASS}>{template.updated}</td>
                      <td className={TD_CLASS}>
                        <div className="flex flex-wrap gap-[6px]">
                          <button
                            type="button"
                            className={`${BTN_SECONDARY} ${BTN_SM}`}
                            onClick={() => openEditTemplate(template)}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className={`${BTN_SECONDARY} ${BTN_SM}`}
                            onClick={() => toggleTemplate(template.id)}
                            disabled={saving}
                          >
                            {template.status === "Active" ? "Deactivate" : "Activate"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={7} className={EMPTY_CLASS}>
                      No templates found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <div
        className={`fixed inset-0 z-[9998] bg-[rgba(17,24,39,0.24)] ${
          ruleDrawerOpen || appDrawerOpen || templateDrawerOpen
            ? "block"
            : "hidden"
        }`}
        onClick={closeDrawers}
      />

      <Drawer
        open={ruleDrawerOpen}
        title={editingRuleId ? "Edit Rule" : "Add Rule"}
        subtitle="Platform compliance definition"
        onClose={closeDrawers}
        footer={
          <>
            <button type="button" className={BTN_SECONDARY} onClick={closeDrawers}>
              Cancel
            </button>
            <button
              type="button"
              className={`${BTN_PRIMARY} ml-auto`}
              onClick={saveRule}
              disabled={saving}
            >
              {saving ? "Saving…" : "Save Rule"}
            </button>
          </>
        }
      >
        <div className={DRAWER_GRID_CLASS}>
          <div className={FULL_CLASS}>
            <label htmlFor="ruleName" className={LABEL_CLASS}>
              Requirement Name
            </label>
            <input
              id="ruleName"
              className={INPUT_CLASS}
              placeholder="e.g. Fire Safety Certificate"
              value={ruleForm.name}
              onChange={(event) => setRuleForm((prev) => ({ ...prev, name: event.target.value }))}
            />
          </div>
          <div>
            <label htmlFor="ruleSource" className={LABEL_CLASS}>
              Source
            </label>
            <select
              id="ruleSource"
              className={INPUT_CLASS}
              value={ruleForm.source}
              onChange={(event) => setRuleForm((prev) => ({ ...prev, source: event.target.value }))}
            >
              {RULE_SOURCES.map((source) => (
                <option key={source} value={source}>
                  {source}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="ruleCategory" className={LABEL_CLASS}>
              Category
            </label>
            <select
              id="ruleCategory"
              className={INPUT_CLASS}
              value={ruleForm.category}
              onChange={(event) => setRuleForm((prev) => ({ ...prev, category: event.target.value }))}
            >
              {RULE_CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="ruleRenewal" className={LABEL_CLASS}>
              Renewal Required
            </label>
            <select
              id="ruleRenewal"
              className={INPUT_CLASS}
              value={ruleForm.renewal}
              onChange={(event) => setRuleForm((prev) => ({ ...prev, renewal: event.target.value }))}
            >
              <option value="Yes">Yes</option>
              <option value="No">No</option>
            </select>
          </div>
          <div>
            <label htmlFor="ruleFrequency" className={LABEL_CLASS}>
              Renewal Frequency
            </label>
            <select
              id="ruleFrequency"
              className={INPUT_CLASS}
              value={ruleForm.frequency}
              onChange={(event) => setRuleForm((prev) => ({ ...prev, frequency: event.target.value }))}
            >
              {RULE_FREQUENCIES.map((frequency) => (
                <option key={frequency} value={frequency}>
                  {frequency}
                </option>
              ))}
            </select>
          </div>
          <div className={FULL_CLASS}>
            <label htmlFor="ruleDescription" className={LABEL_CLASS}>
              Description
            </label>
            <textarea
              id="ruleDescription"
              className={TEXTAREA_CLASS}
              placeholder="Short operational description"
              value={ruleForm.description}
              onChange={(event) =>
                setRuleForm((prev) => ({ ...prev, description: event.target.value }))
              }
            />
          </div>
        </div>
      </Drawer>

      <Drawer
        open={appDrawerOpen}
        title="Applicability"
        subtitle={appRuleName}
        onClose={closeDrawers}
        footer={
          <>
            <button type="button" className={BTN_SECONDARY} onClick={closeDrawers}>
              Cancel
            </button>
            <button
              type="button"
              className={`${BTN_PRIMARY} ml-auto`}
              onClick={saveApplicability}
              disabled={saving}
            >
              {saving ? "Saving…" : "Save Applicability"}
            </button>
          </>
        }
      >
        <div className={DRAWER_GRID_CLASS}>
          <div className={FULL_CLASS}>
            <label htmlFor="appScope" className={LABEL_CLASS}>
              Scope
            </label>
            <select
              id="appScope"
              className={INPUT_CLASS}
              value={appForm.scope}
              onChange={(event) => setAppForm((prev) => ({ ...prev, scope: event.target.value }))}
            >
              {APP_SCOPES.map((scope) => (
                <option key={scope} value={scope}>
                  {scope}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="appBoard" className={LABEL_CLASS}>
              Board
            </label>
            <select
              id="appBoard"
              className={INPUT_CLASS}
              value={appForm.board}
              onChange={(event) => setAppForm((prev) => ({ ...prev, board: event.target.value }))}
            >
              {BOARDS.map((board) => (
                <option key={board} value={board}>
                  {board}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="appState" className={LABEL_CLASS}>
              State
            </label>
            <select
              id="appState"
              className={INPUT_CLASS}
              value={appForm.state}
              onChange={(event) => setAppForm((prev) => ({ ...prev, state: event.target.value }))}
            >
              {stateOptions.map((stateName) => (
                <option key={stateName} value={stateName}>
                  {stateName}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="appSchoolType" className={LABEL_CLASS}>
              School Type
            </label>
            <select
              id="appSchoolType"
              className={INPUT_CLASS}
              value={appForm.schoolType}
              onChange={(event) =>
                setAppForm((prev) => ({ ...prev, schoolType: event.target.value }))
              }
            >
              {SCHOOL_TYPES.map((schoolType) => (
                <option key={schoolType} value={schoolType}>
                  {schoolType}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="appFacility" className={LABEL_CLASS}>
              Facility
            </label>
            <select
              id="appFacility"
              className={INPUT_CLASS}
              value={appForm.facility}
              onChange={(event) => setAppForm((prev) => ({ ...prev, facility: event.target.value }))}
            >
              {FACILITIES.map((facility) => (
                <option key={facility} value={facility}>
                  {facility}
                </option>
              ))}
            </select>
          </div>
        </div>
      </Drawer>

      <Drawer
        open={templateDrawerOpen}
        title={editingTemplateId ? "Edit Template" : "Add Template"}
        subtitle="Reusable compliance set"
        onClose={closeDrawers}
        footer={
          <>
            <button type="button" className={BTN_SECONDARY} onClick={closeDrawers}>
              Cancel
            </button>
            <button
              type="button"
              className={`${BTN_PRIMARY} ml-auto`}
              onClick={saveTemplate}
              disabled={saving}
            >
              {saving ? "Saving…" : "Save Template"}
            </button>
          </>
        }
      >
        <div className={DRAWER_GRID_CLASS}>
          <div className={FULL_CLASS}>
            <label htmlFor="templateName" className={LABEL_CLASS}>
              Template Name
            </label>
            <input
              id="templateName"
              className={INPUT_CLASS}
              placeholder="e.g. CBSE Standard School"
              value={templateForm.name}
              onChange={(event) =>
                setTemplateForm((prev) => ({ ...prev, name: event.target.value }))
              }
            />
          </div>
          <div>
            <label htmlFor="templateBoard" className={LABEL_CLASS}>
              Board
            </label>
            <select
              id="templateBoard"
              className={INPUT_CLASS}
              value={templateForm.board}
              onChange={(event) =>
                setTemplateForm((prev) => ({ ...prev, board: event.target.value }))
              }
            >
              {BOARDS.map((board) => (
                <option key={board} value={board}>
                  {board}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="templateSchoolType" className={LABEL_CLASS}>
              School Type
            </label>
            <select
              id="templateSchoolType"
              className={INPUT_CLASS}
              value={templateForm.schoolType}
              onChange={(event) =>
                setTemplateForm((prev) => ({ ...prev, schoolType: event.target.value }))
              }
            >
              {SCHOOL_TYPES.map((schoolType) => (
                <option key={schoolType} value={schoolType}>
                  {schoolType}
                </option>
              ))}
            </select>
          </div>
          <div className={FULL_CLASS}>
            <label className={LABEL_CLASS}>Included Rules</label>
            {templateRuleChoices.length ? (
              <div className={CHECKS_CLASS}>
                {templateRuleChoices.map((rule) => (
                  <label className={CHECK_CLASS} key={rule.id}>
                    <input
                      type="checkbox"
                      className="h-auto w-auto"
                      checked={templateForm.ruleIds.includes(rule.id)}
                      onChange={(event) => toggleTemplateRule(rule.id, event.target.checked)}
                    />
                    <span>
                      {rule.name}
                      {rule.status === "Inactive" ? " (Inactive)" : ""}
                    </span>
                  </label>
                ))}
              </div>
            ) : (
              <div className={MUTED_SMALL_CLASS}>No active or draft rules available.</div>
            )}
          </div>
        </div>
      </Drawer>

      <div
        className={`fixed bottom-5 right-5 z-[10001] rounded-md bg-[#20242c] px-[14px] py-[11px] text-white shadow-[0_8px_24px_rgba(0,0,0,0.18)] ${
          toast ? "block" : "hidden"
        }`}
        role="status"
        aria-live="polite"
      >
        {toast}
      </div>
    </div>
  );
}

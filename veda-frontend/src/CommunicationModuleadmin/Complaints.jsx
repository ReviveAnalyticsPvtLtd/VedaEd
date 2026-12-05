import { getAuthRole, getStoredUser } from "../utils/authStorage";
import React, { useEffect, useMemo, useState } from "react";
import HelpInfo from "../components/HelpInfo";
import { FiSearch, FiPaperclip } from "react-icons/fi";
import complaintAPI from "../services/complaintAPI";
import { studentAPI } from "../services/studentAPI";
import staffAPI from "../services/staffAPI";
import classAPI from "../services/classAPI";

/* ===================== ID GENERATORS ===================== */
const genReplyId = () =>
  `RPL-${Math.floor(100000 + Math.random() * 900000)}`;

/* 🔥 PANEL MEMBERS */
const concernPanel = [
  "Principal",
  "Vice Principal",
  "Coordinator",
];

export default function AdminComplaints() {
  const [activeTab, setActiveTab] = useState("raise");
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(null);

  // Current session user. Read from the persisted session instead of a
  // hardcoded id: the backend rejects any party id that is not the caller's own
  // (rejectForeignActor -> 403), which previously aborted the very first fetch
  // in this component and left every dropdown empty.
  const currentUser = useMemo(() => {
    let stored = {};
    try {
      stored = (getStoredUser() || {});
    } catch (_) {
      stored = {};
    }
    const role = stored.role || getAuthRole() || "admin";
    return {
      // The backend accepts either the caller's own party refId or their own
      // User._id, so mirror the documented `user.refId || user._id` order.
      id: stored.refId || stored._id || "",
      name: stored.name || "Admin",
      model: role.charAt(0).toUpperCase() + role.slice(1),
    };
  }, []);

  /* ===================== FORM ===================== */
  const [form, setForm] = useState({
    category: "",
    type: "",
    subject: "",
    message: "",
    attachment: null,

    /* NEW ADMIN LOGIC */
    complaintAgainst: "", // student | staff

    /* STUDENT FLOW */
    class: "",
    section: "",
    studentId: "",
    notifyParents: true,
    notifyTeacher: false,

    /* STAFF FLOW */
    staffId: "",
    panel: [],
  });

  /* ===================== DATA ===================== */
  const [myComplaints, setMyComplaints] = useState([]);
  const [logs, setLogs] = useState([]);
  const [studentsData, setStudentsData] = useState([]);
  const [classList, setClassList] = useState([]);
  const [staffList, setStaffList] = useState([]);
  const [selected, setSelected] = useState(null);
  const [reply, setReply] = useState("");
  const [search, setSearch] = useState("");

  /* ===================== FETCH DATA ===================== */
  // Each list loads independently on purpose. A single shared try/catch meant
  // one failing endpoint (e.g. the permission-gated /students) silently wiped
  // out every other list, so the staff and student dropdowns rendered empty.
  const fetchData = async () => {
    setLoading(true);
    const failures = [];

    if (currentUser.id) {
      try {
        const myComplaintsRes = await complaintAPI.getUserComplaints(currentUser.id, currentUser.model);
        if (myComplaintsRes?.success) {
          setMyComplaints(myComplaintsRes.data || []);
        }
      } catch (error) {
        console.error("Error fetching my complaints:", error);
        failures.push("your complaints");
      }
    }

    try {
      const logsRes = await complaintAPI.getComplaints();
      if (logsRes?.success) {
        setLogs(logsRes.data || []);
      }
    } catch (error) {
      console.error("Error fetching complaint logs:", error);
      failures.push("complaint logs");
    }

    try {
      const studentsRes = await studentAPI.getAllStudents();
      // /students responds with { success, count, students }, not a bare array.
      const students = Array.isArray(studentsRes) ? studentsRes : studentsRes?.students;
      if (Array.isArray(students)) {
        setStudentsData(
          students.map((s) => {
            // SIS students carry a populated `parent` ref; admission-pending
            // records carry a plain `parents` object instead.
            const parent = s.parent && typeof s.parent === "object" ? s.parent : {};
            const parents = s.parents && typeof s.parents === "object" ? s.parents : {};
            return {
              id: s._id,
              name: s.personalInfo?.fullName || s.personalInfo?.name || "N/A",
              // Class/section live under personalInfo (already populated to
              // their names by the controller), not under `academicInfo`.
              class: s.personalInfo?.class || "N/A",
              section: s.personalInfo?.section || "N/A",
              parentId: parent.parentId || parents.parentId || "N/A",
              parentName: parent.fatherName || parents.fatherName || "N/A",
              parentPhone:
                parent.fatherPhone ||
                parents.fatherPhone ||
                parent.contactDetails?.mobileNumber ||
                parents.contactDetails?.mobileNumber ||
                "N/A",
            };
          })
        );
      }
    } catch (error) {
      console.error("Error fetching students:", error);
      failures.push("the student list");
    }

    try {
      const clsRes = await classAPI.getAllClasses();
      const list = Array.isArray(clsRes)
        ? clsRes
        : Array.isArray(clsRes?.data)
        ? clsRes.data
        : [];
      setClassList(list);
    } catch (error) {
      console.error("Error fetching classes:", error);
    }

    try {
      const staffRes = await staffAPI.getAllStaff();
      if (staffRes?.staff) {
        setStaffList(
          staffRes.staff.map((s) => ({
            id: s._id,
            name: s.personalInfo?.name || "N/A",
            role: s.personalInfo?.role || "N/A",
          }))
        );
      }
    } catch (error) {
      console.error("Error fetching staff:", error);
      failures.push("the staff list");
    }

    setLoadError(
      failures.length
        ? `Could not load ${failures.join(", ")}. The affected dropdowns will be empty.`
        : null
    );
    setLoading(false);
  };

  useEffect(() => {
    fetchData();
  }, [currentUser]);

  const filteredMyComplaints = useMemo(() => {
  if (!search) return myComplaints;
  return myComplaints.filter((c) =>
    c.subject.toLowerCase().includes(search.toLowerCase())
  );
}, [search, myComplaints]);

const summary = useMemo(() => {
  return {
    total: logs.length,
    pending: logs.filter((c) => c.status === "Pending" || c.status === "submitted").length,
    reviewed: logs.filter((c) => c.status === "Reviewed" || c.status === "under_review").length,
    resolved: logs.filter((c) => c.status === "Resolved" || c.status === "resolved").length,
    rejected: logs.filter((c) => c.status === "Rejected" || c.status === "rejected").length,
  };
}, [logs]);

const sendReplyMyComplaints = async () => {
  if (!reply.trim() || !selected) return;

  try {
    setLoading(true);
    const res = await complaintAPI.addResponse(selected._id, {
      responder: currentUser.id,
      responderModel: currentUser.model,
      response: reply.trim(),
      userId: currentUser.id,
      userModel: currentUser.model
    });
    if (res.success) {
      alert("Reply sent successfully");
      setReply("");
      fetchData();
      const refreshed = await complaintAPI.getComplaint(selected._id);
      setSelected(refreshed.data);
    }
  } catch (error) {
    console.error("Error sending reply:", error);
    alert("Failed to send reply");
  } finally {
    setLoading(false);
  }
};

const sendReplyLogs = async () => {
  if (!reply.trim() || !selected) return;

  try {
    setLoading(true);
    const res = await complaintAPI.addResponse(selected._id, {
      responder: currentUser.id,
      responderModel: currentUser.model,
      response: reply.trim(),
      userId: currentUser.id,
      userModel: currentUser.model
    });
    if (res.success) {
      alert("Reply sent successfully");
      setReply("");
      fetchData();
      const refreshed = await complaintAPI.getComplaint(selected._id);
      setSelected(refreshed.data);
    }
  } catch (error) {
    console.error("Error sending reply:", error);
    alert("Failed to send reply");
  } finally {
    setLoading(false);
  }
};

const updateStatus = async (status) => {
  if (!selected) return;

  try {
    setLoading(true);
    const res = await complaintAPI.updateStatus(selected._id, {
      status,
      userId: currentUser.id,
      userModel: currentUser.model
    });
    if (res.success) {
      alert(`Status updated to ${status}`);
      fetchData();
      setSelected(p => ({ ...p, status }));
    }
  } catch (error) {
    console.error("Error updating status:", error);
    alert(error?.response?.data?.message || "Failed to update status");
  } finally {
    setLoading(false);
  }
};

  /* ===================== DERIVED ===================== */
  const filteredStudents = studentsData.filter(
    (s) => s.class === form.class && s.section === form.section
  );

  const classes = useMemo(() => {
    const fromStudents = studentsData.map((s) => s.class).filter(Boolean);
    const fromClasses = classList.map((c) => (typeof c === "string" ? c : c?.name || c?.className)).filter(Boolean);
    return [...new Set([...fromClasses, ...fromStudents])].filter((c) => c && c !== "N/A").sort();
  }, [studentsData, classList]);

  const sections = useMemo(() => {
    if (!form.class) return [];
    const fromStudents = studentsData
      .filter((s) => s.class === form.class)
      .map((s) => s.section)
      .filter(Boolean);

    const matchingClassObj = classList.find(
      (c) => (typeof c === "string" ? c : c?.name || c?.className) === form.class
    );
    const fromClassObj = matchingClassObj && Array.isArray(matchingClassObj.sections)
      ? matchingClassObj.sections.map((sec) => (typeof sec === "string" ? sec : sec?.name)).filter(Boolean)
      : [];

    return [...new Set([...fromClassObj, ...fromStudents])].filter((s) => s && s !== "N/A").sort();
  }, [studentsData, classList, form.class]);

  const selectedStudent = studentsData.find(
    (s) => s.id === form.studentId
  );

  const selectedStaff = staffList.find(
    (s) => s.id === form.staffId
  );

 const togglePanel = (role) => {
  setForm((p) => {
    const panelArr = Array.isArray(p.panel) ? p.panel : [];

    return {
      ...p,
      panel: panelArr.includes(role)
        ? panelArr.filter((r) => r !== role)
        : [...panelArr, role],
    };
  });
};


  /* ===================== SUBMIT ===================== */
  const submitComplaint = async () => {
    if (!form.category || !form.type || !form.subject || !form.message) {
      alert("Please fill all required fields");
      return;
    }

    if (!form.complaintAgainst) {
      alert("Select Complaint Against");
      return;
    }

    if (
      form.complaintAgainst === "student" &&
      (!form.class || !form.section || !form.studentId)
    ) {
      alert("Select student details");
      return;
    }

    if (
      form.complaintAgainst === "staff" &&
      (!form.staffId || form.panel.length === 0)
    ) {
      alert("Select staff & concern panel");
      return;
    }

   const sendTo = [];
   if (form.complaintAgainst === "student") {
     if (form.notifyParents) sendTo.push("Parent");
     if (form.notifyTeacher) sendTo.push("Class Teacher");
   }

   try {
     setLoading(true);
     const payload = {
       complainant: currentUser.id,
       complainantModel: currentUser.model,
       subject: form.subject,
       description: form.message,
       category: form.category,
       status: "Pending",
       complaintAgainst: form.complaintAgainst,
       sendTo,
       targetUser: form.complaintAgainst === "student" ? selectedStudent?.id : selectedStaff?.id,
       targetUserModel: form.complaintAgainst === "student" ? "Student" : "Staff",
       panel: form.complaintAgainst === "staff" ? form.panel : [],
     };

const res = await complaintAPI.createComplaint(payload);
      if (res?.success) {
        alert("Complaint raised successfully");
        fetchData();
        setForm({
          category: "",
          type: "",
          subject: "",
          message: "",
          attachment: null,
          complaintAgainst: "",
          class: "",
          section: "",
          studentId: "",
          notifyParents: true,
          notifyTeacher: false,
          staffId: "",
          panel: [],
        });
      } else {
        // The backend can answer 2xx with success:false, so surface the reason
        // instead of silently doing nothing.
        alert(res?.message || "Failed to submit complaint");
      }
    } catch (error) {
      console.error("Error submitting complaint:", error);
      alert(
        error?.response?.data?.message ||
          (error?.response?.status
            ? `Failed to submit complaint (HTTP ${error.response.status})`
            : "Failed to submit complaint")
      );
    } finally {
     setLoading(false);
   }
  };


  /* ===================== UI ===================== */
  return (
    <div className="p-0 m-0 min-h-screen">
      <div className="flex justify-between items-center mb-4">
        <div>
          <h2 className="text-2xl font-bold">Complaints</h2>
          <p className="text-sm text-gray-500">
            Raise complaints against students or staff, track submitted complaints, and manage school-wide complaint resolution (Pending → Reviewed → Resolved / Rejected).
          </p>
        </div>
        <HelpInfo
          title="Admin Complaints Help"
          description="Raise Complaint submits a new concern; My Complaints lists complaints raised by your account; Complaint Logs lists all school complaints for review, response, and resolution."
        />
      </div>

      {/* ================= TABS (SAME AS TEACHER) ================= */}
      <div className="flex gap-6 text-sm mb-3 border-b text-gray-600">
        {["raise", "my", "logs"].map((t) => (
          <button
            key={t}
            onClick={() => {
              setActiveTab(t);
              setSelected(null);
              setReply("");
              setSearch("");
            }}
            className={`pb-2 ${
              activeTab === t
                ? "text-blue-600 border-b-2 border-blue-600 font-semibold"
                : "text-gray-500 hover:text-blue-600"
            }`}
          >
            {t === "raise"
              ? "Raise Complaint"
              : t === "my"
              ? "My Complaints"
              : "Complaint Logs"}
          </button>
        ))}
      </div>

      {/* ================= LOAD FAILURES (previously console-only) ================= */}
      {loadError && (
        <div className="mb-3 flex items-start justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          <span>{loadError}</span>
          <button
            onClick={() => setLoadError(null)}
            className="shrink-0 font-semibold text-amber-900 hover:underline"
            aria-label="Dismiss"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* ================= RAISE COMPLAINT ================= */}
      {activeTab === "raise" && (
        <div className="bg-white p-4 rounded-lg border shadow-sm">
           {/* CATEGORY */}
          <div className="mb-5">
            <label className="block font-medium text-gray-700 mb-1">
              Complaint Category *
            </label>
            <select
              className="w-full border rounded-lg px-3 py-2.5 text-sm"
              value={form.category}
              onChange={(e) =>
                setForm({ ...form, category: e.target.value, type: "" })
              }
            >
              <option value="">Select Category</option>
              <option>Academic</option>
              <option>Behaviour & Discipline</option>
              <option>Attendance</option>
              <option>Facility / Infrastructure</option>
              <option>Safety & Security</option>
              <option>Other</option>
            </select>
          </div>

          {/* TYPE */}
          {form.category && (
            <div className="mb-5">
              <label className="block font-medium text-gray-700 mb-1">
                Complaint Type *
              </label>
              <select
                className="w-full border rounded-lg px-3 py-2.5 text-sm"
                value={form.type}
                onChange={(e) => setForm({ ...form, type: e.target.value })}
              >
                <option value="">Select Type</option>

                {form.category === "Behaviour & Discipline" && (
                  <>
                    <option>Student Misbehaviour</option>
                    <option>Bullying / Harassment</option>
                    <option>Disrespect to Teacher</option>
                    <option>Physical Fight</option>
                  </>
                )}

                {form.category === "Academic" && (
                  <>
                    <option>Poor Performance</option>
                    <option>Homework Not Submitted</option>
                    <option>Cheating</option>
                  </>
                )}

                {form.category === "Attendance" && (
                  <>
                    <option>Late Coming</option>
                    <option>Irregular Attendance</option>
                  </>
                )}

                {form.category === "Other" && <option>Other Issue</option>}

                {form.category === "Facility / Infrastructure" && (
                  <>
                    <option>Classroom Issue</option>
                    <option>Equipment Fault</option>
                  </>
                )}

                {form.category === "Safety & Security" && (
                  <>
                    <option>Safety Concern</option>
                    <option>Security Breach</option>
                  </>
                )}
              </select>
            </div>
          )}

          {/* CATEGORY + TYPE (UNCHANGED) */}
          {/* … SAME AS YOUR CODE (kept intentionally) */}

          {/* ================= COMPLAINT AGAINST ================= */}
          <div className="mb-6">
            <label className="block font-medium text-gray-700 mb-2">
              Complaint Against *
            </label>

            <div className="flex gap-6 text-sm">
              {["student", "staff"].map((v) => (
                <label key={v} className="flex items-center gap-2">
                  <input
                    type="radio"
                    checked={form.complaintAgainst === v}
                    onChange={() =>
                      setForm({
                        ...form,
                        complaintAgainst: v,
                        class: "",
                        section: "",
                        studentId: "",
                        staffId: "",
                        panel: [],
                      })
                    }
                  />
                  {v === "student" ? "Student" : "Staff"}
                </label>
              ))}
            </div>
          </div>

          {/* ================= STUDENT FLOW ================= */}
          {form.complaintAgainst === "student" && (
            <>
             {/* CLASS */}
              <div className="mb-5">
                <label className="block font-medium text-gray-700 mb-1">
                 Student Class *
                </label>
                <select
                  className="w-full border rounded-lg px-3 py-2.5 text-sm"
                  value={form.class}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      class: e.target.value,
                      section: "",
                      studentId: "",
                    })
                  }
                >
                  <option value="">Select Class</option>
                  {classes.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              {/* SECTION */}
              {form.class && (
                <div className="mb-5">
                  <label className="block font-medium text-gray-700 mb-1">
Student Section *
                  </label>
                  <select
                    className="w-full border rounded-lg px-3 py-2.5 text-sm"
                    value={form.section}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        section: e.target.value,
                        studentId: "",
                      })
                    }
                  >
                    <option value="">Select Section</option>
                    {sections.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* STUDENT */}
              {form.section && (
                <div className="mb-5">
                  <label className="block font-medium text-gray-700 mb-1">
                    Student Name *
                  </label>
                  <select
                    className="w-full border rounded-lg px-3 py-2.5 text-sm"
                    value={form.studentId}
                    onChange={(e) =>
                      setForm({ ...form, studentId: e.target.value })
                    }
                  >
                    <option value="">Select Student</option>
                    {filteredStudents.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* PARENT DETAILS */}
              {selectedStudent && (
                <div className="mb-6 bg-gray-50 border rounded-lg p-4 text-sm text-gray-700">
                  <p className="font-medium mb-2 text-sm text-gray-700">
                    Parent Details (Auto-filled)
                  </p>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <span className="text-gray-500">Parent Name:</span>
                      <p className="font-medium">{selectedStudent.parentName}</p>
                    </div>

                    <div>
                      <span className="text-gray-500">Parent ID:</span>
                      <p className="font-medium">{selectedStudent.parentId}</p>
                    </div>

                    <div>
                      <span className="text-gray-500">Student:</span>
                      <p className="font-medium">
                        {selectedStudent.name} (Class {selectedStudent.class} -{" "}
                        {selectedStudent.section})
                      </p>
                    </div>

                    <div>
                      <span className="text-gray-500">Contact:</span>
                      <p className="font-medium">{selectedStudent.parentPhone}</p>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
          {/* ================= SEND COMPLAINT TO ================= */}
{selectedStudent && (
  <div className="mb-5">
    
    <p className="font-medium text-gray-700 mb-3 ">
      Send Concern To *
    </p>

    <div className="flex gap-8 text-sm">
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={form.notifyParents}
          onChange={() =>
            setForm((p) => ({
              ...p,
              notifyParents: !p.notifyParents,
            }))
          }
        />
        Parent
      </label>

      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={form.notifyTeacher}
          onChange={() =>
            setForm((p) => ({
              ...p,
              notifyTeacher: !p.notifyTeacher,
            }))
          }
        />
        Class Teacher
      </label>
    </div>

  
  </div>
)}


          {/* ================= STAFF FLOW ================= */}
          {form.complaintAgainst === "staff" && (
            <>
              <div className="mb-5">
                <label className="block font-medium text-gray-700 mb-1">
                  Select Staff *
                </label>
                <select
                  className="w-full border rounded-lg px-3 py-2.5 text-sm"
                  value={form.staffId}
                  onChange={(e) =>
                    setForm({ ...form, staffId: e.target.value })
                  }
                >
                  <option value="">Select Staff</option>
                  {staffList.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.role})
                    </option>
                  ))}
                </select>
              </div>

              {selectedStaff && (
                <div className="mb-6 bg-gray-50 border rounded-lg p-4">
                  <p className="font-medium mb-2 text-gray-700">
                    Panel For Concern *
                  </p>

                  <div className="grid grid-cols-2 gap-3 text-sm">
                    {concernPanel.map((p) => (
                      <label key={p} className="flex gap-2">
                        <input
                          type="checkbox"
                          checked={form.panel.includes(p)}
                          onChange={() => togglePanel(p)}
                        />
                        {p}
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {/* SUBJECT + DESCRIPTION + ATTACHMENT (UNCHANGED) */}
           {/* SUBJECT */}
                    <div className="mb-5">
                      <label className="block font-medium text-gray-700 mb-1">
                         Complaint Detail*
                      </label>
                      <input
                        className="w-full border rounded-lg px-3 py-2.5 text-sm"
                        value={form.subject}
                        onChange={(e) => setForm({ ...form, subject: e.target.value })}
                      />
                    </div>
          
                    {/* DESCRIPTION */}
                    <div className="mb-6">
                      <label className="block font-medium text-gray-700 mb-1">
                        Explain the  Concern in Description *
                      </label>
                      <textarea
                        rows={4}
                        className="w-full border rounded-lg px-3 py-2.5 text-sm"
                        value={form.message}
                        onChange={(e) => setForm({ ...form, message: e.target.value })}
                      />
                    </div>
          
                    {/* ATTACHMENT */}
                    <div className="mb-6">
                      <label
                        className="flex items-center gap-2 text-blue-600 cursor-pointer select-none"
                        title={form.attachment ? form.attachment.name : "Attach File"}
                      >
                        <FiPaperclip />
                        {form.attachment ? form.attachment.name : "Attach File"}
                        <input
                          type="file"
                          className="hidden"
                          onChange={(e) =>
                            setForm({ ...form, attachment: e.target.files[0] })
                          }
                        />
                      </label>
                      <p className="text-xs text-gray-500 mt-1">
              Supported formats: PNG, JPG, JPEG, PDF, Excel (XLS, XLSX)
            </p>
                    </div>

          <div className="text-right">
            <button
              onClick={submitComplaint}
              className="px-5 py-2.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition"
            >
              Submit Complaint
            </button>
          </div>
        </div>
      )}

      {/* ================= MY COMPLAINTS + LOGS ================= */}
        {/* ================= MY COMPLAINTS ================= */}
           {activeTab === "my" && (
  <div className="grid grid-cols-3 gap-3">
    {/* ================= LEFT: COMPLAINT LIST ================= */}
    <div className="bg-white border rounded shadow-sm max-h-[600px] overflow-y-auto">
      <div className="p-3 border-b flex gap-2 items-center">
        <FiSearch />
        <input
          type="search"
          className="w-full outline-none"
          placeholder="Search complaints..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {loading && <p className="text-center p-4">Loading...</p>}
      {!loading && filteredMyComplaints.length === 0 && (
        <p className="text-center p-6 text-gray-400">
          No complaints found.
        </p>
      )}

      {filteredMyComplaints.map((c) => (
        <div
          key={c._id}
          className={`cursor-pointer p-3 border-b last:border-none ${
            selected?._id === c._id
              ? "bg-blue-50 border-blue-400"
              : "hover:bg-gray-50"
          }`}
          onClick={() => {
            setSelected(c);
            setReply("");
          }}
        >
          <div className="flex justify-between items-center">
            <h3 className="font-semibold">{c.subject}</h3>
            <span
              className={`font-semibold px-2 py-0.5 rounded-full ${
                c.status === "Pending" || c.status === "submitted"
                  ? "bg-yellow-200 text-yellow-800"
                  : c.status === "Replied" || c.status === "Reviewed"
                  ? "bg-green-200 text-green-800"
                  : "bg-gray-200 text-gray-700"
              }`}
            >
              {c.status}
            </span>
          </div>

          {/* Send To */}
          {Array.isArray(c.sendTo) && c.sendTo.length > 0 && (
            <p className="text-gray-600 mt-1">
              To: {c.sendTo.join(", ")}
            </p>
          )}

          {/* Target User Complaint */}
          {c.targetUser && (
            <p className="text-gray-600 mt-1">
              Against {c.targetUserModel}: {c.targetUser.personalInfo?.fullName || c.targetUser.personalInfo?.name}
            </p>
          )}

          <p className="text-gray-500 mt-1">
            Created at: {new Date(c.createdAt).toLocaleString()}
          </p>
        </div>
      ))}
    </div>

    {/* ================= RIGHT: SELECTED COMPLAINT ================= */}
    <div className="col-span-2 bg-white border rounded shadow-sm p-3 max-h-[600px] overflow-y-auto">
      {!selected && (
        <p className="text-center text-gray-400">
          Select a complaint to see details
        </p>
      )}

      {selected && (
        <>
          <h3 className="font-bold text-lg mb-3">
            {selected.subject}
          </h3>

          <p className="text-gray-600 mb-2">
            Status:{" "}
            <span
              className={`font-semibold px-2 py-0.5 rounded-full ${
                selected.status === "Pending" || selected.status === "submitted"
                  ? "bg-yellow-200 text-yellow-800"
                  : selected.status === "Replied" || selected.status === "Reviewed"
                  ? "bg-green-200 text-green-800"
                  : "bg-gray-200 text-gray-700"
              }`}
            >
              {selected.status}
            </span>
          </p>

          {/* Target User */}
          {selected.targetUser && (
            <p className="mb-2 text-gray-700">
              <span className="font-semibold">Against {selected.targetUserModel}:</span>{" "}
              {selected.targetUser.personalInfo?.fullName || selected.targetUser.personalInfo?.name}
            </p>
          )}

          {/* Messages */}
          <div className="space-y-3 mb-5">
            {/* Original Message */}
            <div className="p-3 rounded-lg bg-gray-100 text-gray-900">
                <p>{selected.description}</p>
                <p className=" text-gray-500 mt-1">{new Date(selected.createdAt).toLocaleString()}</p>
                <p className=" text-gray-600 font-semibold">You (Initial)</p>
            </div>

            {Array.isArray(selected?.responses) &&
              selected.responses.map((m, idx) => (
                <div
                  key={m._id || idx}
                  className={`p-3 rounded-lg ${
                    m.responder === currentUser.id
                      ? "bg-blue-100 text-blue-900 self-end"
                      : "bg-gray-100 text-gray-900"
                  }`}
                >
                  <p>{m.response}</p>
                  <p className="text-gray-500 mt-1">{new Date(m.responseDate).toLocaleString()}</p>
                  <p className="text-gray-600 font-semibold">
                    {m.responder === currentUser.id ? "You" : m.responderModel}
                  </p>
                </div>
              ))}
          </div>

          {/* Reply */}
          <textarea
            rows={3}
            className="w-full border rounded-lg px-3 py-2.5 mb-3"
            placeholder="Type your reply here..."
            value={reply}
            onChange={(e) => setReply(e.target.value)}
          />

          <div className="flex gap-3 justify-end">
            <button
              className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 transition"
              onClick={sendReplyMyComplaints}
              disabled={loading}
            >
              {loading ? "Sending..." : "Send Reply"}
            </button>
          </div>
        </>
      )}
    </div>
  </div>
)}

      
            {/* ================= COMPLAINT LOGS ================= */}
          {activeTab === "logs" && (
        <div className="space-y-3">
          {/* ================= Complaint Logs Summary (full width box) ================= */}
          <div className="bg-white border rounded-xl shadow-lg p-4">
            <h3 className="font-semibold text-lg text-gray-800">Complaint Logs Summary</h3>
            <p className="text-gray-600 mt-2">
              Total: <span className="font-semibold">{summary.total}</span> | Pending:{" "}
              <span className="font-semibold text-yellow-600">{summary.pending}</span> | Reviewed:{" "}
              <span className="font-semibold text-blue-600">{summary.reviewed}</span> | Resolved:{" "}
              <span className="font-semibold text-green-600">{summary.resolved}</span> | Rejected:{" "}
              <span className="font-semibold text-gray-600">{summary.rejected}</span>
            </p>
          </div>
      
          {/* ================= Logs List + Selected Log Details side by side ================= */}
          <div className="grid grid-cols-3 gap-3">
            {/* Logs List */}
            <div className="bg-white border rounded-xl shadow-md max-h-[600px] overflow-y-auto p-3">
              {loading && <p className="text-center p-4">Loading...</p>}
              {!loading && logs.length === 0 ? (
                <p className="text-center text-gray-400">No complaint logs found.</p>
              ) : (
                logs.map((log) => (
                  <div
                    key={log._id}
                    className={`cursor-pointer p-4 mb-4 rounded-lg border last:mb-0 ${
                      selected?._id === log._id
                        ? "bg-blue-50 border-blue-400"
                        : "hover:bg-gray-50 border-gray-200"
                    }`}
                    onClick={() => {
                      setSelected(log);
                      setReply("");
                    }}
                  >
                    <h4 className="font-semibold text-lg">{log.subject}</h4>
                    <p className=" text-gray-600 mt-1">
                      Raised By: <span className="font-medium">{log.complainantModel}</span> | Status:{" "}
                      <span
                        className={`inline-block px-2 py-0.5 rounded-full font-semibold ${
                          log.status === "Pending" || log.status === "submitted"
                            ? "bg-yellow-200 text-yellow-800"
                            : log.status === "Reviewed" || log.status === "Replied"
                            ? "bg-green-200 text-green-800"
                            : "bg-gray-200 text-gray-700"
                        }`}
                      >
                        {log.status}
                      </span>
                    </p>
                    {log.targetUser && (
                      <p className="text-xs text-gray-600 mt-1">
                        Against {log.targetUserModel}: {log.targetUser.personalInfo?.fullName || log.targetUser.personalInfo?.name}
                      </p>
                    )}
                    <p className="text-xs text-gray-500 mt-1">{new Date(log.createdAt).toLocaleString()}</p>
                  </div>
                ))
              )}
            </div>
      
            {/* Selected Log Details */}
            <div className="col-span-2 bg-white border rounded-xl shadow-md p-3 max-h-[600px] overflow-y-auto flex flex-col">
              {!selected ? (
                <p className="text-center text-gray-400 mt-40">Select a complaint log to see details</p>
              ) : (
                <>
                  <h3 className="font-bold text-2xl mb-3">{selected.subject}</h3>
                  <p className="text-sm text-gray-700 mb-3">
                    Status:{" "}
                    <span
                      className={`inline-block px-3 py-1 rounded-full font-semibold ${
                        selected.status === "Pending" || selected.status === "submitted"
                          ? "bg-yellow-200 text-yellow-800"
                          : selected.status === "Reviewed" || selected.status === "Replied"
                          ? "bg-green-200 text-green-800"
                          : "bg-gray-200 text-gray-700"
                      }`}
                    >
                      {selected.status}
                    </span>
                  </p>
      
                  {selected.targetUser && (
                    <p className="text-base mb-5 text-gray-800">
                      Against {selected.targetUserModel}: <span className="font-medium">{selected.targetUser.personalInfo?.fullName || selected.targetUser.personalInfo?.name}</span>
                    </p>
                  )}
      
                  <div className="space-y-4 mb-6 flex-grow overflow-y-auto">
                    {/* Original Message */}
                    <div className="p-4 rounded-lg bg-gray-100 text-gray-900 border-l-4 border-gray-300">
                        <p className="font-semibold text-xs text-gray-500 uppercase mb-1">Initial Complaint</p>
                        <p className="mb-1">{selected.description}</p>
                        <p className="text-xs text-gray-500">{new Date(selected.createdAt).toLocaleString()}</p>
                        <p className="text-xs text-gray-600 font-semibold">{selected.complainantModel}</p>
                    </div>

                   {Array.isArray(selected?.responses) &&
  selected.responses.map((m, idx) => (
                      <div
                        key={m._id || idx}
                        className={`p-4 rounded-lg ${
                          m.responder === currentUser.id ? "bg-blue-100 text-blue-900 self-end border-r-4 border-blue-300" : "bg-gray-100 text-gray-900 border-l-4 border-gray-300"
                        }`}
                      >
                        <p className="mb-1">{m.response}</p>
                        <p className="text-xs text-gray-500">{new Date(m.responseDate).toLocaleString()}</p>
                        <p className="text-xs text-gray-600 font-semibold">{m.responder === currentUser.id ? "You" : m.responderModel}</p>
                      </div>
                    ))}
                  </div>
      
                  <textarea
                    rows={4}
                    className="w-full border rounded-lg px-4 py-3 text-sm mb-4 resize-none"
                    placeholder="Type your reply here..."
                    value={reply}
                    onChange={(e) => setReply(e.target.value)}
                  />
      
                  <div className="flex gap-4 justify-between items-center">
                    <div className="flex gap-3">
                      <button
                        onClick={() => updateStatus("Pending")}
                        className="px-4 py-2 text-sm rounded bg-yellow-300 text-yellow-900 hover:bg-yellow-400 transition"
                      >
                        Mark Pending
                      </button>
                      <button
                        onClick={() => updateStatus("Reviewed")}
                        className="px-4 py-2 text-sm rounded bg-green-300 text-green-900 hover:bg-green-400 transition"
                      >
                        Mark Reviewed
                      </button>
                      <button
                        onClick={() => updateStatus("Resolved")}
                        className="px-4 py-2 text-sm rounded bg-gray-300 text-gray-900 hover:bg-gray-400 transition"
                      >
                        Mark Resolved
                      </button>
                    </div>
      
                    <button
                      onClick={sendReplyLogs}
                      className="px-6 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 transition"
                      disabled={loading}
                    >
                      {loading ? "Sending..." : "Send Reply"}
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
      
    </div>
  );
}

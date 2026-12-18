import { FiUser, FiUsers } from "react-icons/fi";
import PortalLogin from "./PortalLogin";

export const STUDENT_PARENT_ROLES = [
  { key: "student", label: "Student", icon: FiUser },
  { key: "parent", label: "Parent", icon: FiUsers },
];

const STUDENT_PARENT_BRAND_HIGHLIGHTS = [
  "Classes, Attendance, Assignments & Exams",
  "Timetable, School Calendar & Fee Updates",
  "Direct Communication with Teachers & School",
];

/**
 * Dedicated login page for VedaSchool students and parents.
 */
export default function StudentParentLogin() {
  return (
    <PortalLogin
      heading="Student & Parent Login"
      subtitle="For students and parents to access their school dashboard"
      brandDescription="Stay connected with classes, attendance, schedules, assignments, and school updates in one place."
      brandHighlights={STUDENT_PARENT_BRAND_HIGHLIGHTS}
      roleOptions={STUDENT_PARENT_ROLES}
      showCreateAndFrontLinks={false}
    />
  );
}

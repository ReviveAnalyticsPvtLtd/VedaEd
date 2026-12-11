import {
  FiArchive,
  FiBook,
  FiDollarSign,
  FiPhone,
  FiShield,
  FiUser,
} from "react-icons/fi";
import PortalLogin from "./PortalLogin";

export const ADMIN_ROLES = [
  { key: "superadmin", label: "Super Admin", icon: FiShield },
  { key: "admin", label: "Admin", icon: FiUser },
  { key: "teacher", label: "Teacher", icon: FiBook },
  { key: "staff", label: "Accountant", icon: FiDollarSign },
  { key: "receptionist", label: "Receptionist", icon: FiPhone },
  { key: "admission", label: "Librarian", icon: FiArchive },
];

const ADMIN_BRAND_HIGHLIGHTS = [
  "School Administration, Academics & Operations",
  "Integrated Communication & Calendar",
  "Secure, Scalable & Cloud Ready",
];

/**
 * Dedicated login page for VedaSchool administrators and staff members.
 */
export default function Login() {
  return (
    <PortalLogin
      heading="Welcome Back"
      subtitle="Login to your dashboard"
      brandDescription="A complete digital ecosystem for modern schools — administration, academics, communication & growth."
      brandHighlights={ADMIN_BRAND_HIGHLIGHTS}
      roleOptions={ADMIN_ROLES}
      showCreateAndFrontLinks={true}
      switchPrompt="Are you a Student or Parent?"
      switchLinkText="Go to Student & Parent Login"
      switchTo="/student-parent-login"
    />
  );
}

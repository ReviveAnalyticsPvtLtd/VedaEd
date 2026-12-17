import { FiFileText, FiMail, FiSend, FiMessageCircle, FiHome } from "react-icons/fi";
import CommunicationSidebarBase from "../components/communication/CommunicationSidebarBase";

export default function CommunicationStudentSidebar({
  searchQuery = "",
  isSidebarOpen,
  setIsSidebarOpen,
}) {
  const menuItems = [
    { name: "Dashboard", path: "/student/communication/dashboard", icon: <FiHome size={18} /> },
    { name: "Logs", path: "/student/communication/logs", icon: <FiFileText size={18} />, end: true },
    { name: "Notices", path: "/student/communication/notices", icon: <FiMail size={18} /> },
    { name: "Messages", path: "/student/communication/messages", icon: <FiSend size={18} /> },
    { name: "Complaints", path: "/student/communication/complaints", icon: <FiMessageCircle size={18} /> },
  ];

  const settingsItems = [
    { label: "Profile Settings", path: "/student/settings/profile" },
    { label: "Account Settings", path: "/student/settings/account" },
  ];

  return (
    <CommunicationSidebarBase
      searchQuery={searchQuery}
      isSidebarOpen={isSidebarOpen}
      setIsSidebarOpen={setIsSidebarOpen}
      menuItems={menuItems}
      settingsItems={settingsItems}
      profileRole="student"
      settingsActivePrefix="/student/settings"
    />
  );
}

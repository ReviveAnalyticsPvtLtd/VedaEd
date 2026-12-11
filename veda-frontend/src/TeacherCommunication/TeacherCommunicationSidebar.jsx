import { FiFileText, FiMail, FiSend, FiMessageCircle, FiHome } from "react-icons/fi";
import CommunicationSidebarBase from "../components/communication/CommunicationSidebarBase";

export default function TeacherCommunicationSidebar({
  searchQuery = "",
  isSidebarOpen,
  setIsSidebarOpen,
}) {
  const menuItems = [
    { name: "Dashboard", path: "/teacher-communication/dashboard", icon: <FiHome size={18} /> },
    { name: "Logs", path: "/teacher-communication/logs", icon: <FiFileText size={18} />, end: true },
    { name: "Notices", path: "/teacher-communication/notices", icon: <FiMail size={18} /> },
    { name: "Messages", path: "/teacher-communication/messages", icon: <FiSend size={18} /> },
    { name: "Complaints", path: "/teacher-communication/complaints", icon: <FiMessageCircle size={18} /> },
  ];

  const settingsItems = [
    { label: "Profile Settings", path: "/teacher/settings/profile" },
    { label: "Account Settings", path: "/teacher/settings/account" },
  ];

  return (
    <CommunicationSidebarBase
      searchQuery={searchQuery}
      isSidebarOpen={isSidebarOpen}
      setIsSidebarOpen={setIsSidebarOpen}
      menuItems={menuItems}
      settingsItems={settingsItems}
      profileRole="teacher"
      settingsActivePrefix="/teacher/settings"
    />
  );
}

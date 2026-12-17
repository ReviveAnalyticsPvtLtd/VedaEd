import { FiFileText, FiMail, FiSend, FiMessageCircle, FiUser } from "react-icons/fi";
import CommunicationSidebarBase from "../components/communication/CommunicationSidebarBase";

export default function CommunicationSidebar({
  searchQuery = "",
  isSidebarOpen,
  setIsSidebarOpen,
}) {
  const menuItems = [
    { name: "Dashboard", path: "/communication", icon: <FiUser size={18} />, end: true },
    { name: "Logs", path: "/communication/logs", icon: <FiFileText size={18} />, end: true },
    { name: "Notices", path: "/communication/notices", icon: <FiMail size={18} /> },
    { name: "Messages", path: "/communication/messages", icon: <FiSend size={18} /> },
    { name: "Complaints", path: "/communication/complaints", icon: <FiMessageCircle size={18} /> },
  ];

  const settingsItems = [
    { label: "Profile Settings", path: "/admin-front/settings/profile" },
    { label: "Account Settings", path: "/admin-front/settings/account" },
  ];

  return (
    <CommunicationSidebarBase
      searchQuery={searchQuery}
      isSidebarOpen={isSidebarOpen}
      setIsSidebarOpen={setIsSidebarOpen}
      menuItems={menuItems}
      settingsItems={settingsItems}
      profileRole="admin"
      settingsActivePrefix="/admin-front/settings"
    />
  );
}

import { FiFileText, FiMail, FiSend, FiMessageCircle, FiHome } from "react-icons/fi";
import CommunicationSidebarBase from "../components/communication/CommunicationSidebarBase";

export default function CommunicationParentSidebar({
  searchQuery = "",
  isSidebarOpen,
  setIsSidebarOpen,
}) {
  const menuItems = [
    { name: "Dashboard", path: "/parent/communication/dashboard", icon: <FiHome size={18} /> },
    { name: "Logs", path: "/parent/communication/logs", icon: <FiFileText size={18} />, end: true },
    { name: "Notices", path: "/parent/communication/notices", icon: <FiMail size={18} /> },
    { name: "Messages", path: "/parent/communication/messages", icon: <FiSend size={18} /> },
    { name: "Complaints", path: "/parent/communication/complaints", icon: <FiMessageCircle size={18} /> },
  ];

  const settingsItems = [
    { label: "Profile Settings", path: "/parent/settings/profile" },
    { label: "Account Settings", path: "/parent/settings/account" },
  ];

  return (
    <CommunicationSidebarBase
      searchQuery={searchQuery}
      isSidebarOpen={isSidebarOpen}
      setIsSidebarOpen={setIsSidebarOpen}
      menuItems={menuItems}
      settingsItems={settingsItems}
      profileRole="parent"
      settingsActivePrefix="/parent/settings"
    />
  );
}

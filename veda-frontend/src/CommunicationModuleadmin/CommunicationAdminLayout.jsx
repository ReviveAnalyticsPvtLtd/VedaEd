import CommunicationModuleLayout from "../components/communication/CommunicationModuleLayout";
import CommunicationSidebar from "./CommunicationSidebar";

export default function CommunicationAdminLayout() {
  return <CommunicationModuleLayout SidebarComponent={CommunicationSidebar} />;
}

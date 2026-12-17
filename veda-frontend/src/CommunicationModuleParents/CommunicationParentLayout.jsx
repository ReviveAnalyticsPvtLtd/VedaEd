import CommunicationModuleLayout from "../components/communication/CommunicationModuleLayout";
import CommunicationParentSidebar from "./CommunicationParentSidebar";

export default function CommunicationParentLayout() {
  return <CommunicationModuleLayout SidebarComponent={CommunicationParentSidebar} />;
}

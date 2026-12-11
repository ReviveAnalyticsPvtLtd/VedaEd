import CommunicationModuleLayout from "../components/communication/CommunicationModuleLayout";
import TeacherCommunicationSidebar from "./TeacherCommunicationSidebar";

export default function TeacherCommunicationLayout() {
  return <CommunicationModuleLayout SidebarComponent={TeacherCommunicationSidebar} />;
}

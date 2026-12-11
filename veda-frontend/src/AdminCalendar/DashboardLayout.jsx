import CalendarModuleLayout from "../components/calendar/CalendarModuleLayout";
import AdminCalendarSidebar from "./Sidebar";

export default function AdminCalendarLayout() {
  return <CalendarModuleLayout SidebarComponent={AdminCalendarSidebar} />;
}

import CalendarModuleLayout from "../components/calendar/CalendarModuleLayout";
import ParentCalendarSidebar from "./ParentCalendarSidebar";

export default function ParentCalendarDashboardLayout() {
  return <CalendarModuleLayout SidebarComponent={ParentCalendarSidebar} />;
}

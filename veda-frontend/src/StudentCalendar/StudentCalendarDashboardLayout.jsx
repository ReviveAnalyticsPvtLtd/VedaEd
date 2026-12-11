import CalendarModuleLayout from "../components/calendar/CalendarModuleLayout";
import StudentCalendarSidebar from "./StudentCalendarSidebar";

export default function StudentCalendarDashboardLayout() {
  return <CalendarModuleLayout SidebarComponent={StudentCalendarSidebar} />;
}

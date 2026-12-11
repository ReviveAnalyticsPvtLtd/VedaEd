import CalendarModuleLayout from "../components/calendar/CalendarModuleLayout";
import TeacherCalendarSidebar from "./TeacherCalendarSidebar";

export default function TeacherCalendarDashboardLayout() {
  return <CalendarModuleLayout SidebarComponent={TeacherCalendarSidebar} />;
}

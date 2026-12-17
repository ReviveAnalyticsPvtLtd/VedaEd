import { useEffect } from "react";
import CommunicationModuleLayout from "../components/communication/CommunicationModuleLayout";
import CommunicationStudentSidebar from "./CommunicationStudentSidebar";
import { getStoredUserJSON, setStoredUser } from "../utils/authStorage";
import { studentAPI } from "../services/studentAPI";

export default function CommunicationStudentLayout() {
  // DEV: Auto-login as first student if no user found
  useEffect(() => {
    const checkUser = async () => {
      const stored = getStoredUserJSON();
      if (!stored) {
        try {
          const students = await studentAPI.getAllStudents();
          const list = students.students || students || [];
          if (list.length > 0) {
            const firstStudent = list[0];
            const userObj = {
              _id: firstStudent._id,
              role: "Student",
              name: firstStudent.personalInfo?.fullName || firstStudent.personalInfo?.name,
              email: firstStudent.personalInfo?.email,
            };
            setStoredUser(userObj);
            console.log("DEV: Auto-logged in as", userObj.name);
            window.dispatchEvent(new Event("storage"));
          }
        } catch (e) {
          console.error("DEV: Auto-login failed", e);
        }
      }
    };
    checkUser();
  }, []);

  return <CommunicationModuleLayout SidebarComponent={CommunicationStudentSidebar} />;
}

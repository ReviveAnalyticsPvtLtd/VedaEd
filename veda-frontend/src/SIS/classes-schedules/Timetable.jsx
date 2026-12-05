import React, { useState } from "react";
import ClassTimetable from "./ClassTimetable";
import TeacherTimetable from "./TeacherTimetable";

const Timetable = () => {
  const [activeTab, setActiveTab] = useState("class"); // default class

  return (
    <div className="p-0 m-0 min-h-screen">
      {/* Sub-Tabs matching SIS standard underline style */}
      <div className="flex gap-6 text-sm mb-4 text-gray-600 border-b border-gray-200">
        <button
          type="button"
          onClick={() => setActiveTab("class")}
          className={`pb-2 transition-colors ${
            activeTab === "class"
              ? "text-blue-600 font-semibold border-b-2 border-blue-600"
              : "text-gray-500 hover:text-gray-700"
          }`}
        >
          Class Timetable
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("teacher")}
          className={`pb-2 transition-colors ${
            activeTab === "teacher"
              ? "text-blue-600 font-semibold border-b-2 border-blue-600"
              : "text-gray-500 hover:text-gray-700"
          }`}
        >
          Teacher Timetable
        </button>
      </div>

      {/* Render Tabs */}
      {activeTab === "class" && <ClassTimetable />}
      {activeTab === "teacher" && <TeacherTimetable />}
    </div>
  );
};

export default Timetable;

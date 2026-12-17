import React from "react";
import UpcomingEventsList from "../components/calendar/UpcomingEventsList";

export default function ParentUpcomingEvents({ events = [], onEventClick = () => {} }) {
  return (
    <UpcomingEventsList
      events={events}
      onEventClick={onEventClick}
      className="w-80 min-w-[320px] border-l bg-white p-5 overflow-y-auto"
      listClassName="space-y-3"
      itemClassName="rounded-lg border bg-white p-4 cursor-pointer hover:bg-gray-50 transition-colors"
      titleClassName="font-semibold text-sm leading-5"
      dateClassName="text-xs text-gray-500 mt-1"
      typeClassName="inline-block mt-3 text-[10px] px-2.5 py-1 rounded-full bg-gray-100"
    />
  );
}

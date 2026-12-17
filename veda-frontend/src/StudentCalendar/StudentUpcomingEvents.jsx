import React from "react";
import UpcomingEventsList from "../components/calendar/UpcomingEventsList";

export default function StudentUpcomingEvents({ events = [], onEventClick = () => {} }) {
  return <UpcomingEventsList events={events} onEventClick={onEventClick} />;
}

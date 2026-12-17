import React from "react";
import UpcomingEventsList from "../components/calendar/UpcomingEventsList";

export default function UpcomingEvents({ events = [], onEventClick = () => {} }) {
  return <UpcomingEventsList events={events} onEventClick={onEventClick} />;
}

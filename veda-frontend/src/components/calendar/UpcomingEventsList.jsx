import React from "react";
import { format, isAfter } from "date-fns";

/**
 * Shared upcoming events list for calendar modules.
 * Role modules can wrap this to keep their existing export names.
 */
export default function UpcomingEventsList({
  events = [],
  onEventClick = () => {},
  title = "Upcoming Events",
  limit = 8,
  className = "w-80 border-l bg-white p-4",
  emptyClassName = "text-sm text-gray-400",
  listClassName = "",
  itemClassName = "mb-3 p-3 rounded border hover:bg-gray-50 cursor-pointer",
  titleClassName = "font-semibold text-sm",
  dateClassName = "text-xs text-gray-500",
  typeClassName = "inline-block mt-1 text-[10px] px-2 py-0.5 rounded bg-gray-100",
}) {
  const upcoming = (Array.isArray(events) ? events : [])
    .filter((e) => e?.start && isAfter(e.start, new Date()))
    .sort((a, b) => a.start - b.start)
    .slice(0, limit);

  return (
    <div className={className}>
      <h3 className="font-semibold text-lg mb-4">{title}</h3>

      {upcoming.length === 0 ? (
        <div className={emptyClassName}>No upcoming events</div>
      ) : (
        <div className={listClassName}>
          {upcoming.map((ev) => (
            <div
              key={ev.id || `${ev.title}-${ev.start}`}
              onClick={() => onEventClick(ev)}
              className={itemClassName}
            >
              <div className={titleClassName}>{ev.title}</div>
              <div className={dateClassName}>
                {format(ev.start, "dd MMM yyyy • p")}
              </div>
              <span className={typeClassName}>{ev.type}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

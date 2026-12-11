import React from "react";
import NoticesOverview from "./Notices/NoticesOverview";
import CommunicationOverviewShell from "../components/communication/CommunicationOverviewShell";

export default function Notices() {
  return (
    <CommunicationOverviewShell
      title="Notices"
      helpTitle="Student Notices Help"
      helpDescription={`Page Description: View important announcements published for students—exam alerts, events, schedule changes, and more.


10.2 Student Notice Overview

One overview tab that lists every notice targeted to you.

Sections:
- Overview Tab: Cards/table entries with notice title, summary, author, and publish date
- Breadcrumb & Header: Keeps you oriented in the Communication > Notices path
- Notice Detail View: Expand a notice to read the full content or download attachments
- Status Badges: Mark new/unread notices with visual cues
- Filters/Search: Tools (if provided) to narrow notices by subject, category, or date range`}
      renderTab={(activeTab) => (activeTab === "overview" ? <NoticesOverview /> : null)}
    />
  );
}

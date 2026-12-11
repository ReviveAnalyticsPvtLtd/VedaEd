import React from "react";
import NoticesOverview from "./Notices/NoticesOverview";
import CommunicationOverviewShell from "../components/communication/CommunicationOverviewShell";

export default function NoticesParents() {
  return (
    <CommunicationOverviewShell
      title="Notices"
      helpTitle="Parent Notices Help"
      helpDescription={`Page Description: Review all school notices that apply to your children. Stay informed about events, exams, and administrative updates.


9.2 Parent Notice Center

Single overview tab summarizing every notice you've received.

Sections:
- Overview Tab: Cards/table rows showing notice title, date, sender, and child association
- Breadcrumb & Header: Keeps you oriented within the Communication module
- Filter/Search Tools: Built into the overview (if provided) to narrow notices by date or category
- Notice Detail: Click a notice to expand or view full content, attachments, or download links
- Status Badges: Indicate unread/new notices for quick attention`}
      renderTab={(activeTab) => (activeTab === "overview" ? <NoticesOverview /> : null)}
    />
  );
}

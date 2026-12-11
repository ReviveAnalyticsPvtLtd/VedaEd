import React from "react";
import MessagesOverview from "./Messages/MessagesOverview";
import CommunicationOverviewShell from "../components/communication/CommunicationOverviewShell";

export default function MessagesParents() {
  return (
    <CommunicationOverviewShell
      title="Parents Messages"
      helpTitle="Parent Messages Help"
      helpDescription={`Page Description: View message summaries delivered to you as a parent. Track which teacher/admin sent the update and read message content inside the overview.


9.1 Parent Messaging Overview

Single-tab layout that highlights the latest communications for your children.

Sections:
- Breadcrumb & Header: Confirms you are viewing the Messages overview
- Overview Tab: Cards/lists showing message subject, sender, channel, and time
- Detail Drawer/Preview: Click entries to read the full message content (component driven)
- Status Pills: Visual indicators for unread/read or important notices
- Search/Filter Controls: Located inside the overview to narrow messages by child or category`}
      renderTab={(activeTab) => (activeTab === "overview" ? <MessagesOverview /> : null)}
    />
  );
}

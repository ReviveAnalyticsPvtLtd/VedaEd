import React from "react";
import MessagesOverview from "./Messages/MessagesOverview";
import CommunicationOverviewShell from "../components/communication/CommunicationOverviewShell";

export default function Messages() {
  return (
    <CommunicationOverviewShell
      title="Messages"
      helpTitle="Student Messages Help"
      helpDescription={`Page Description: Check all messages sent to you as a student. Review sender details, message text, and timestamps inside the overview.


10.1 Student Messaging Overview

Single overview tab showing the most recent conversations delivered to your account.

Sections:
- Breadcrumb & Header: Confirms you're on the Messages overview
- Overview Tab: Cards/list entries for each message with sender, channel, and time
- Message Detail Panel: Click an entry to open the full message, attachments, or replies
- Status Indicators: Icons/labels for unread, urgent, or important messages
- Filters & Search: Tools (if provided) to filter by channel or timeframe`}
      renderTab={(activeTab) => (activeTab === "overview" ? <MessagesOverview /> : null)}
    />
  );
}

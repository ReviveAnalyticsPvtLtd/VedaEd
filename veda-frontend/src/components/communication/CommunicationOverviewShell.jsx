import React, { useState } from "react";
import HelpInfo from "../HelpInfo";

/**
 * Shared shell for simple communication pages (overview tabs + header + help).
 * Used by role modules to avoid duplicating identical wrappers.
 */
export default function CommunicationOverviewShell({
  title,
  helpTitle,
  helpDescription,
  tabs = [{ key: "overview", label: "Overview" }],
  defaultTab = "overview",
  renderTab,
}) {
  const [activeTab, setActiveTab] = useState(defaultTab);

  return (
    <div className="p-0 m-0 min-h-screen">
      <div className="flex justify-between items-center mb-4">
        <h2 className="text-2xl font-bold">{title}</h2>
        <HelpInfo title={helpTitle} description={helpDescription} />
      </div>

      <div className="flex gap-6 text-sm mb-3 text-gray-600 border-b">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={`capitalize pb-2 ${
              activeTab === tab.key
                ? "text-blue-600 font-semibold border-b-2 border-blue-600"
                : "text-gray-500 hover:text-gray-700"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="bg-white p-3 rounded-lg shadow-sm border">
        {renderTab(activeTab)}
      </div>
    </div>
  );
}

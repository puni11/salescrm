
import { registerAIToolHandler } from "@/lib/ai/tools/executor";

import { getFollowUps } from "../handlers/followUpHandlers";
import { getFollowUpSummary } from "../handlers/followUpSummaryHandler";
import { getLeadActivity } from "../handlers/activityHandlers";
import { getLeadDetails, searchLeads } from "../handlers/leadHandlers";

let toolsRegistered = false;

export function registerAITools() {
  if (toolsRegistered) {
    console.log("[AI REGISTER] Tools already registered");
    return;
  }

  console.log("[AI REGISTER] Registering AI tools...");

  registerAIToolHandler("searchLeads", searchLeads);
  registerAIToolHandler("getLeadDetails", getLeadDetails);
  registerAIToolHandler("getLeadActivity", getLeadActivity);
  registerAIToolHandler("getFollowUps", getFollowUps);
  registerAIToolHandler("getFollowUpSummary", getFollowUpSummary);

  toolsRegistered = true;

  console.log("[AI REGISTER] Registered tools:", [
    "searchLeads",
    "getLeadDetails",
    "getLeadActivity",
    "getFollowUps",
    "getFollowUpSummary",
  ]);
}

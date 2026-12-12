import type { Incident } from "@/types";
import {
  INCIDENT_PRIORITY_CONFIG,
  OFFICER_VERIFICATION_CONFIG,
  OPERATIONAL_STATUS_CONFIG,
} from "@/config/officer-statuses";

/**
 * Builds a sanitised plain-text operational incident brief without citizen
 * personal contact details. Clearly labelled as demonstration output when in demo mode.
 */
export function buildSanitizedIncidentBrief(params: {
  incidents: readonly Incident[];
  isDemo: boolean;
  generatedBy: string;
}): string {
  const generatedAt = new Date().toISOString();
  const active = params.incidents.filter(
    (inc) => inc.operationalStatus !== "RESOLVED",
  );
  const pending = params.incidents.filter(
    (inc) =>
      inc.verificationStatus === "PENDING_REVIEW" ||
      inc.verificationStatus === "UNDER_REVIEW",
  );

  const lines: string[] = [
    "GAJASENTINEL — FOREST OPERATIONS INCIDENT BRIEF",
    params.isDemo
      ? "MODE: DEMONSTRATION BRIEF (SAMPLE DATA ONLY — NOT FOR LIVE DISPATCH)"
      : "MODE: OPERATIONAL BRIEF",
    `Generated at: ${generatedAt}`,
    `Prepared by: ${params.generatedBy}`,
    `Summary: ${params.incidents.length} total incidents (${active.length} active, ${pending.length} pending/under review)`,
    "Privacy note: Citizen names and personal contact details are omitted.",
    "",
    "------------------------------------------------------------",
    "",
  ];

  for (const inc of params.incidents) {
    const priorityLabel = INCIDENT_PRIORITY_CONFIG[inc.priority].label;
    const verificationLabel =
      OFFICER_VERIFICATION_CONFIG[inc.verificationStatus].label;
    const operationalLabel =
      OPERATIONAL_STATUS_CONFIG[inc.operationalStatus].label;

    lines.push(`${inc.code} — ${inc.title}`);
    lines.push(
      `  Location: ${inc.generalLocation} (${inc.districtOrArea})`,
    );
    lines.push(
      `  Priority: ${priorityLabel} | Verification: ${verificationLabel} | Status: ${operationalLabel}`,
    );
    lines.push(
      `  Observed: ${inc.observedAtIso} | Linked reports: ${inc.associatedReportIds.length}`,
    );
    if (inc.activeAssignment) {
      lines.push(
        `  Assigned unit: ${inc.activeAssignment.unitCode} (${inc.activeAssignment.responderName})`,
      );
    }
    lines.push(`  Summary: ${inc.summary}`);
    lines.push("");
  }

  return lines.join("\n");
}

export function downloadIncidentBriefFile(params: {
  incidents: readonly Incident[];
  isDemo: boolean;
  generatedBy: string;
}): void {
  if (typeof window === "undefined") return;
  const content = buildSanitizedIncidentBrief(params);
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const dateStamp = new Date().toISOString().slice(0, 10);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `gajasentinel-${params.isDemo ? "demo-" : ""}brief-${dateStamp}.txt`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

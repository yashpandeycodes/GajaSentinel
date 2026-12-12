"use client";

import { useState } from "react";
import { Check, Eye, Link2, X } from "lucide-react";
import { RELATED_SIGHTING_STATUS_CONFIG } from "@/config/officer-statuses";
import { SectionHeader } from "@/components/shared/section-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { SurfaceCard } from "@/components/shared/surface-card";
import {
  formatHerdCountLabel,
  formatShortTimestamp,
} from "@/lib/operations/lifecycle";
import type { RelatedSighting, RelatedSightingStatus } from "@/types";
import { OfficerVerificationBadge } from "./incident-badges";

interface RelatedSightingsPanelProps {
  incidentCode: string;
  associatedReportIds: readonly string[];
  relatedSightings: readonly RelatedSighting[];
  onUpdateAssociation: (params: {
    relatedSightingId: string;
    status: Exclude<RelatedSightingStatus, "SUGGESTED">;
  }) => Promise<void>;
}

export function RelatedSightingsPanel({
  incidentCode,
  associatedReportIds,
  relatedSightings,
  onUpdateAssociation,
}: RelatedSightingsPanelProps) {
  const [inspecting, setInspecting] = useState<RelatedSighting | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const handleAction = async (
    relatedSightingId: string,
    status: Exclude<RelatedSightingStatus, "SUGGESTED">,
  ) => {
    setUpdatingId(relatedSightingId);
    try {
      await onUpdateAssociation({ relatedSightingId, status });
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <SurfaceCard elevation="raised" padding="md" className="space-y-4">
      <SectionHeader
        title="Related Sightings"
        subtitle={`Citizen reports linked or suggested for ${incidentCode} (kept distinct from incident ID)`}
      />

      {/* Confirmed Linked Citizen Report IDs */}
      <div className="gs-surface-soft rounded-xl px-3.5 py-2.5 flex flex-wrap items-center gap-2 text-[12px]">
        <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
          <Link2 className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
          Linked reports ({associatedReportIds.length}):
        </span>
        {associatedReportIds.length === 0 ? (
          <span className="text-text-muted">
            Officer-logged incident without citizen report link.
          </span>
        ) : (
          associatedReportIds.map((reportId) => (
            <span
              key={reportId}
              className="rounded-md border border-border bg-surface px-2 py-0.5 font-mono text-[11px] font-medium text-foreground"
            >
              {reportId}
            </span>
          ))
        )}
      </div>

      {/* Candidate Related Sightings Queue */}
      {relatedSightings.length === 0 ? (
        <p className="rounded-xl border border-border-subtle bg-surface-secondary/40 px-3.5 py-3 text-[12px] text-text-secondary">
          No candidate nearby sightings are currently suggested for correlation.
        </p>
      ) : (
        <div className="space-y-3">
          {relatedSightings.map((rel) => {
            const relCfg =
              RELATED_SIGHTING_STATUS_CONFIG[rel.associationStatus];
            const busy = updatingId === rel.id;

            return (
              <article
                key={rel.id}
                className="rounded-xl border border-border bg-surface p-3.5 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[12px] font-semibold text-foreground">
                      {rel.reportId}
                    </span>
                    <StatusBadge tone={relCfg.tone}>{relCfg.label}</StatusBadge>
                    <OfficerVerificationBadge status={rel.verificationStatus} />
                  </div>
                  <span className="font-mono text-[11px] text-text-muted gs-tabular">
                    {formatShortTimestamp(rel.observedAtIso)}
                  </span>
                </div>

                <div className="text-[12px] text-text-secondary">
                  <span className="font-medium text-foreground">
                    {rel.localityName}
                  </span>{" "}
                  · {formatHerdCountLabel(rel.elephantCount)}
                </div>

                <p className="text-[12px] text-text-secondary leading-relaxed">
                  {rel.associationReason}
                </p>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setInspecting(rel)}
                    className="gs-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[12px] font-medium"
                  >
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Inspect report</span>
                  </button>

                  {rel.associationStatus !== "CONFIRMED" && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleAction(rel.id, "CONFIRMED")}
                      className="gs-btn-primary inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[12px] font-medium disabled:opacity-60"
                    >
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Confirm association</span>
                    </button>
                  )}

                  {rel.associationStatus !== "DISMISSED" && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleAction(rel.id, "DISMISSED")}
                      className="gs-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[12px] font-medium text-text-secondary disabled:opacity-60"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Dismiss</span>
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      <p className="text-[11px] text-text-muted leading-relaxed">
        Officer confirmation is required before associating a candidate report.
        Separate sightings are not assumed to represent the same animal herd.
      </p>

      {/* Inspect Related Report Modal */}
      {inspecting && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="inspect-related-title"
        >
          <div className="gs-surface-raised w-full max-w-md rounded-2xl p-5 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-mono text-[12px] font-semibold text-primary">
                  {inspecting.reportId}
                </p>
                <h3
                  id="inspect-related-title"
                  className="text-[16px] font-semibold text-foreground"
                >
                  {inspecting.localityName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setInspecting(null)}
                aria-label="Close report inspection"
                className="gs-btn-secondary flex h-8 w-8 items-center justify-center rounded-xl"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="gs-surface-soft rounded-xl p-3 text-[12px] space-y-1.5">
              <p>
                <strong>Observed:</strong>{" "}
                {formatShortTimestamp(inspecting.observedAtIso)}
              </p>
              <p>
                <strong>Reported count:</strong>{" "}
                {formatHerdCountLabel(inspecting.elephantCount)}
              </p>
              <p>
                <strong>Description:</strong>{" "}
                {inspecting.description ?? "No written description provided."}
              </p>
              <p className="text-text-secondary">
                <strong>Correlation note:</strong> {inspecting.associationReason}
              </p>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setInspecting(null)}
                className="gs-btn-secondary rounded-xl px-4 py-2 text-[13px] font-medium"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </SurfaceCard>
  );
}

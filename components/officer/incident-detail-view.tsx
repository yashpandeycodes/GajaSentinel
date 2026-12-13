"use client";

import Link from "next/link";
import { useState } from "react";
import { AlertCircle, ArrowLeft, Compass, MapPin, Users } from "lucide-react";
import { INCIDENT_PRIORITY_CONFIG } from "@/config/officer-statuses";
import { SampleDataNotice } from "@/components/shared/sample-data-notice";
import { SurfaceCard } from "@/components/shared/surface-card";
import { useOperations } from "@/hooks/use-operations";
import {
  formatHerdCountLabel,
  formatMovementLabel,
  formatShortTimestamp,
} from "@/lib/operations/lifecycle";
import type { IncidentPriority } from "@/types";
import { EvidenceAssessmentPanel } from "./evidence-assessment-panel";
import {
  OfficerVerificationBadge,
  OperationalStatusBadge,
  PriorityBadge,
} from "./incident-badges";
import { MultimodalEvidenceViewer } from "./multimodal-evidence-viewer";
import { OperationalTimeline } from "./operational-timeline";
import { RelatedSightingsPanel } from "./related-sightings-panel";
import { ResponderAssignmentPanel } from "./responder-assignment-panel";
import { SettlementExposurePanel } from "./settlement-exposure-panel";
import { VerificationControls } from "./verification-controls";

interface IncidentDetailViewProps {
  incidentId: string;
}

export function IncidentDetailView({ incidentId }: IncidentDetailViewProps) {
  const {
    responders,
    loading,
    error,
    isDemoData,
    getIncidentByIdOrCode,
    getSightingsForIncident,
    getEventsForIncident,
    updateVerificationStatus,
    updatePriority,
    updateOperationalStatus,
    assignResponder,
    updateRelatedSighting,
    requestDemoAssessmentPreview,
  } = useOperations();

  const [priorityFeedback, setPriorityFeedback] = useState<string | null>(null);
  const incident = getIncidentByIdOrCode(incidentId);

  if (error) {
    return (
      <SurfaceCard elevation="raised" padding="lg" className="space-y-3">
        <div className="flex items-start gap-3">
          <AlertCircle
            className="h-5 w-5 text-warning shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <div>
            <h1 className="text-[18px] font-semibold text-foreground">
              Incident service unavailable
            </h1>
            <p className="mt-1 text-[13px] text-text-secondary">
              {error.message}
            </p>
          </div>
        </div>
        <Link
          href="/officer/incidents"
          className="gs-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-[13px] font-medium"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Incident Management</span>
        </Link>
      </SurfaceCard>
    );
  }

  if (loading) {
    return (
      <SurfaceCard elevation="raised" padding="lg">
        <p className="text-[13px] text-text-secondary">
          Loading incident record {incidentId}...
        </p>
      </SurfaceCard>
    );
  }

  if (!incident) {
    return (
      <SurfaceCard elevation="raised" padding="lg" className="space-y-3">
        <h1 className="text-[20px] font-semibold text-foreground">
          Incident record not found
        </h1>
        <p className="text-[13px] text-text-secondary">
          No incident matching reference{" "}
          <span className="font-mono font-medium text-foreground">
            {incidentId}
          </span>{" "}
          exists in the current session. Note that demonstration reports added in
          memory reset on full browser reload.
        </p>
        <div>
          <Link
            href="/officer/incidents"
            className="gs-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-[13px] font-medium"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Return to Incident Management</span>
          </Link>
        </div>
      </SurfaceCard>
    );
  }

  const sightings = getSightingsForIncident(incident);
  const events = getEventsForIncident(incident.id);

  const handlePriorityChange = async (nextPriority: IncidentPriority) => {
    setPriorityFeedback(null);
    const res = await updatePriority({
      incidentId: incident.id,
      priority: nextPriority,
    });
    if (!res.ok) {
      setPriorityFeedback(res.error.message);
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Navigation & Incident Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href="/officer/incidents"
          className="inline-flex items-center gap-1.5 text-[13px] font-medium text-text-secondary hover:text-foreground transition-colors"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Incident Management</span>
        </Link>

        {isDemoData && (
          <SampleDataNotice label="Demonstration incident workspace" />
        )}
      </div>

      <SurfaceCard elevation="raised" padding="md" className="space-y-4">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="space-y-2 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[13px] font-semibold text-primary">
                {incident.code}
              </span>
              <PriorityBadge priority={incident.priority} />
              <OfficerVerificationBadge status={incident.verificationStatus} />
              <OperationalStatusBadge status={incident.operationalStatus} />
            </div>

            <h1 className="text-[24px] sm:text-[26px] font-semibold tracking-[-0.02em] leading-tight text-foreground">
              {incident.title}
            </h1>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-text-secondary">
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                {incident.generalLocation} · {incident.districtOrArea}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Users className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                {formatHerdCountLabel(incident.elephantCount)}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Compass className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                {formatMovementLabel(incident.movementDirection)}
              </span>
            </div>
          </div>

          {/* Priority Adjustment Control & Timestamps */}
          <div className="flex flex-col gap-2 lg:items-end shrink-0">
            <div className="flex items-center gap-2">
              <label
                htmlFor="incident-priority-select"
                className="text-[12px] font-medium text-text-secondary"
              >
                Priority:
              </label>
              <select
                id="incident-priority-select"
                value={incident.priority}
                onChange={(event) =>
                  handlePriorityChange(event.target.value as IncidentPriority)
                }
                className="gs-surface-recessed h-9 rounded-xl px-3 text-[12px] font-medium text-foreground"
              >
                {(
                  Object.keys(INCIDENT_PRIORITY_CONFIG) as IncidentPriority[]
                ).map((key) => (
                  <option key={key} value={key}>
                    {INCIDENT_PRIORITY_CONFIG[key].label}
                  </option>
                ))}
              </select>
            </div>
            <div className="text-[11px] font-mono text-text-muted gs-tabular space-y-0.5 lg:text-right">
              <p>Observed: {formatShortTimestamp(incident.observedAtIso)}</p>
              <p>Last updated: {formatShortTimestamp(incident.updatedAtIso)}</p>
            </div>
          </div>
        </div>

        {priorityFeedback && (
          <p role="alert" className="text-[12px] font-medium text-danger">
            {priorityFeedback}
          </p>
        )}
      </SurfaceCard>

      {/* Main Two-Column Asymmetric Command Layout */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,62fr)_minmax(0,38fr)]">
        {/* Left Column: Evidence, AI Assessment, Related Sightings */}
        <div className="space-y-5 min-w-0">
          <MultimodalEvidenceViewer
            sightings={sightings}
            fallbackSummary={incident.summary}
            fallbackLocation={`${incident.generalLocation} (${incident.districtOrArea})`}
            fallbackObservedAtIso={incident.observedAtIso}
            fallbackPhotoPreviewUrl={incident.officerPhotoPreviewUrl}
            fallbackPhotoFileName={incident.officerPhotoFileName}
          />

          <EvidenceAssessmentPanel
            assessment={incident.evidenceAssessment}
            incidentVerificationStatus={incident.verificationStatus}
            isDemo={isDemoData}
            incidentId={incident.id}
            reportId={incident.primaryReportId}
            onRequestDemoPreview={async () => {
              const res = await requestDemoAssessmentPreview(incident.id);
              return res.ok
                ? { ok: true }
                : { ok: false, errorMessage: res.error.message };
            }}
          />

          <RelatedSightingsPanel
            incidentCode={incident.code}
            associatedReportIds={incident.associatedReportIds}
            relatedSightings={incident.relatedSightings}
            onUpdateAssociation={async ({ relatedSightingId, status }) => {
              await updateRelatedSighting({
                incidentId: incident.id,
                relatedSightingId,
                status,
              });
            }}
          />
        </div>

        {/* Right Column: Verification, Responder Assignment, Settlement Exposure, Timeline */}
        <div className="space-y-5 min-w-0">
          <VerificationControls
            incidentCode={incident.code}
            currentStatus={incident.verificationStatus}
            verificationNote={incident.verificationNote}
            isDemo={isDemoData}
            onUpdateVerification={async ({ verificationStatus, note }) => {
              const res = await updateVerificationStatus({
                incidentId: incident.id,
                verificationStatus,
                note,
              });
              return res.ok
                ? { ok: true }
                : { ok: false, errorMessage: res.error.message };
            }}
          />

          <ResponderAssignmentPanel
            incident={incident}
            responders={responders}
            isDemo={isDemoData}
            onAssignResponder={async ({ responderId, instructions }) => {
              const res = await assignResponder({
                incidentId: incident.id,
                responderId,
                instructions,
              });
              return res.ok
                ? { ok: true }
                : { ok: false, errorMessage: res.error.message };
            }}
            onUpdateOperationalStatus={async ({
              operationalStatus,
              resolutionNote,
            }) => {
              const res = await updateOperationalStatus({
                incidentId: incident.id,
                operationalStatus,
                resolutionNote,
              });
              return res.ok
                ? { ok: true }
                : { ok: false, errorMessage: res.error.message };
            }}
          />

          <SettlementExposurePanel exposures={incident.settlementExposures} />

          <OperationalTimeline
            events={events}
            title="Incident History"
            subtitle={`Chronological decisions & status log for ${incident.code}`}
          />
        </div>
      </div>
    </div>
  );
}

"use client";

import { useState } from "react";
import { CheckCircle2, Navigation, Radio, ShieldCheck } from "lucide-react";
import { OPERATIONAL_STATUS_CONFIG } from "@/config/officer-statuses";
import { SectionHeader } from "@/components/shared/section-header";
import { SurfaceCard } from "@/components/shared/surface-card";
import {
  ALLOWED_OPERATIONAL_TRANSITIONS,
  formatShortTimestamp,
} from "@/lib/operations/lifecycle";
import type {
  Incident,
  OperationalStatus,
  ResponderSummary,
} from "@/types";
import { ActionConfirmationDialog } from "./action-confirmation-dialog";
import { OperationalStatusBadge } from "./incident-badges";
import { ResponderAssignmentModal } from "./responder-assignment-modal";

interface ResponderAssignmentPanelProps {
  incident: Incident;
  responders: readonly ResponderSummary[];
  isDemo: boolean;
  onAssignResponder: (params: {
    responderId: string;
    instructions: string;
  }) => Promise<{ ok: boolean; errorMessage?: string }>;
  onUpdateOperationalStatus: (params: {
    operationalStatus: OperationalStatus;
    resolutionNote?: string;
  }) => Promise<{ ok: boolean; errorMessage?: string }>;
}

export function ResponderAssignmentPanel({
  incident,
  responders,
  isDemo,
  onAssignResponder,
  onUpdateOperationalStatus,
}: ResponderAssignmentPanelProps) {
  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [resolveDialogOpen, setResolveDialogOpen] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const allowedNextStatuses = ALLOWED_OPERATIONAL_TRANSITIONS[
    incident.operationalStatus
  ].filter((status) => status !== "RESOLVED");

  const canResolve = ALLOWED_OPERATIONAL_TRANSITIONS[
    incident.operationalStatus
  ].includes("RESOLVED");

  const handleTransition = async (nextStatus: OperationalStatus) => {
    setStatusError(null);
    setUpdatingStatus(true);
    try {
      const res = await onUpdateOperationalStatus({
        operationalStatus: nextStatus,
      });
      if (!res.ok) {
        setStatusError(
          res.errorMessage ?? "Transition not permitted for current incident state.",
        );
      }
    } finally {
      setUpdatingStatus(false);
    }
  };

  return (
    <SurfaceCard elevation="raised" padding="md" className="space-y-4">
      <SectionHeader
        title="Response Coordination"
        subtitle="Controlled responder dispatch and operational lifecycle"
        action={<OperationalStatusBadge status={incident.operationalStatus} />}
      />

      {/* Active Responder Assignment Readout */}
      {incident.activeAssignment ? (
        <div className="gs-surface-soft rounded-xl p-3.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Navigation
                className="h-4 w-4 text-primary shrink-0"
                aria-hidden="true"
              />
              <span className="font-mono text-[12px] font-semibold text-foreground">
                {incident.activeAssignment.unitCode}
              </span>
              <span className="text-[13px] font-medium text-foreground">
                {incident.activeAssignment.responderName}
              </span>
            </div>
            <span className="font-mono text-[11px] text-primary font-medium">
              {incident.activeAssignment.status}
            </span>
          </div>

          <p className="text-[12px] text-text-secondary leading-relaxed">
            {incident.activeAssignment.instructions}
          </p>

          <p className="font-mono text-[11px] text-text-muted gs-tabular">
            Assigned {formatShortTimestamp(incident.activeAssignment.assignedAtIso)}{" "}
            by {incident.activeAssignment.assignedBy}
          </p>
        </div>
      ) : (
        <div className="gs-surface-soft rounded-xl p-3.5">
          <p className="text-[13px] font-medium text-foreground">
            No field unit assigned
          </p>
          <p className="mt-0.5 text-[12px] text-text-secondary">
            Responders are only assigned upon explicit officer confirmation.
          </p>
        </div>
      )}

      {incident.resolutionNote && (
        <div className="rounded-xl border border-[#C5DFCF] bg-[#E6F2EB]/65 p-3 text-[12px]">
          <p className="font-semibold text-[#226644]">Resolution summary</p>
          <p className="mt-1 text-foreground">{incident.resolutionNote}</p>
        </div>
      )}

      {incident.assignmentHistory && incident.assignmentHistory.length > 0 && (
        <div className="rounded-xl border border-border bg-surface-secondary/35 p-3 space-y-2 text-[12px]">
          <p className="font-semibold text-foreground">
            Assignment History ({incident.assignmentHistory.length})
          </p>
          <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
            {incident.assignmentHistory.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/60 bg-surface px-2.5 py-1.5"
              >
                <div className="min-w-0">
                  <span className="font-mono font-semibold text-foreground">
                    {item.unitCode}
                  </span>{" "}
                  <span className="text-foreground">{item.responderName}</span>
                  {item.rejectionReason && (
                    <p className="text-[11px] text-danger">
                      Rejected: {item.rejectionReason}
                    </p>
                  )}
                  <p className="font-mono text-[10px] text-text-muted">
                    Assigned {formatShortTimestamp(item.assignedAtIso)}
                    {item.completedAtIso
                      ? ` · Done ${formatShortTimestamp(item.completedAtIso)}`
                      : ""}
                  </p>
                </div>
                <span className="font-mono text-[10px] font-semibold text-text-secondary">
                  {item.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {statusError && (
        <p role="alert" className="text-[12px] font-medium text-danger">
          {statusError}
        </p>
      )}

      {/* Primary Assign Responder Button */}
      <button
        type="button"
        disabled={
          incident.operationalStatus === "RESOLVED" ||
          incident.verificationStatus === "REJECTED"
        }
        onClick={() => {
          setStatusError(null);
          setAssignModalOpen(true);
        }}
        className="gs-btn-primary w-full inline-flex min-h-[40px] items-center justify-center gap-2 rounded-xl px-4 py-2 text-[13px] font-medium disabled:opacity-50"
      >
        <Radio className="h-4 w-4" aria-hidden="true" />
        <span>
          {incident.activeAssignment
            ? "Reassign field responder"
            : "Assign field responder"}
        </span>
      </button>

      {/* Operational Lifecycle Transitions */}
      <div className="border-t border-border-subtle pt-3 space-y-2.5">
        <p className="text-[12px] font-medium text-text-secondary">
          Valid lifecycle transitions
        </p>
        <div className="flex flex-wrap gap-2">
          {allowedNextStatuses.map((nextStatus) => (
            <button
              key={nextStatus}
              type="button"
              disabled={updatingStatus}
              onClick={() => handleTransition(nextStatus)}
              className="gs-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[12px] font-medium disabled:opacity-50"
            >
              <span>Move to {OPERATIONAL_STATUS_CONFIG[nextStatus].label}</span>
            </button>
          ))}

          {canResolve && (
            <button
              type="button"
              disabled={updatingStatus}
              onClick={() => {
                setStatusError(null);
                setResolveDialogOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#C5DFCF] bg-[#E6F2EB] px-3 py-1.5 text-[12px] font-medium text-[#226644] hover:bg-[#D8EBDF] transition-colors"
            >
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Resolve incident</span>
            </button>
          )}
        </div>
        <p className="text-[11px] text-text-muted">
          Closing an incident requires a documented resolution note and releases
          assigned units back to available status.
        </p>
      </div>

      <ResponderAssignmentModal
        open={assignModalOpen}
        incidentId={incident.id}
        incidentCode={incident.code}
        incidentLocation={incident.generalLocation}
        currentlyAssignedId={incident.assignedResponderId}
        responders={responders}
        isDemo={isDemo}
        onClose={() => setAssignModalOpen(false)}
        onAssign={onAssignResponder}
      />

      {resolveDialogOpen && (
        <ActionConfirmationDialog
          open={resolveDialogOpen}
          title={`Resolve ${incident.code}`}
          description="Confirm that field perimeter monitoring or herd containment has completed and enter a final resolution note."
          confirmLabel="Mark incident resolved"
          requireNote
          noteLabel="Resolution note"
          notePlaceholder="e.g. Patrol verified herd moved 2 km back inside core reserve boundary."
          isDemo={isDemo}
          onCancel={() => setResolveDialogOpen(false)}
          onConfirm={async (resolutionNote) => {
            const res = await onUpdateOperationalStatus({
              operationalStatus: "RESOLVED",
              resolutionNote,
            });
            if (!res.ok) {
              setStatusError(res.errorMessage ?? "Unable to resolve incident.");
            } else {
              setResolveDialogOpen(false);
            }
          }}
        />
      )}

      {incident.operationalStatus === "RESOLVED" && (
        <p className="flex items-center gap-1.5 text-[12px] text-success font-medium">
          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
          Incident closed. Reopen to Monitoring above if renewed activity occurs.
        </p>
      )}
    </SurfaceCard>
  );
}

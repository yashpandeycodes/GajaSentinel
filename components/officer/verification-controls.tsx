"use client";

import { useState } from "react";
import {
  CheckCircle2,
  Clock,
  HelpCircle,
  MessageSquarePlus,
  XCircle,
} from "lucide-react";
import { SectionHeader } from "@/components/shared/section-header";
import { SurfaceCard } from "@/components/shared/surface-card";
import type { OfficerVerificationStatus } from "@/types";
import { ActionConfirmationDialog } from "./action-confirmation-dialog";
import { OfficerVerificationBadge } from "./incident-badges";

interface VerificationControlsProps {
  incidentCode: string;
  currentStatus: OfficerVerificationStatus;
  verificationNote?: string;
  isDemo: boolean;
  onUpdateVerification: (params: {
    verificationStatus: OfficerVerificationStatus;
    note?: string;
  }) => Promise<{ ok: boolean; errorMessage?: string }>;
}

interface PendingDecisionConfig {
  status: OfficerVerificationStatus;
  title: string;
  description: string;
  confirmLabel: string;
  confirmTone: "primary" | "danger";
  requireNote: boolean;
  noteLabel: string;
  notePlaceholder: string;
}

export function VerificationControls({
  incidentCode,
  currentStatus,
  verificationNote,
  isDemo,
  onUpdateVerification,
}: VerificationControlsProps) {
  const [pendingDecision, setPendingDecision] =
    useState<PendingDecisionConfig | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const openDecision = (cfg: PendingDecisionConfig) => {
    setActionError(null);
    setPendingDecision(cfg);
  };

  const handleConfirm = async (note: string) => {
    if (!pendingDecision) return;
    const res = await onUpdateVerification({
      verificationStatus: pendingDecision.status,
      note: note || undefined,
    });
    if (!res.ok) {
      setActionError(res.errorMessage ?? "Unable to update verification status.");
    } else {
      setPendingDecision(null);
    }
  };

  return (
    <SurfaceCard elevation="raised" padding="md" className="space-y-4">
      <SectionHeader
        title="Officer Verification"
        subtitle="Human authority required to establish report status"
        action={<OfficerVerificationBadge status={currentStatus} />}
      />

      {verificationNote && (
        <div className="gs-surface-soft rounded-xl p-3 text-[12px]">
          <p className="font-medium text-text-muted">Latest verification note</p>
          <p className="mt-1 text-foreground leading-relaxed">
            {verificationNote}
          </p>
        </div>
      )}

      {actionError && (
        <p role="alert" className="text-[12px] font-medium text-danger">
          {actionError}
        </p>
      )}

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <button
          type="button"
          disabled={currentStatus === "VERIFIED"}
          onClick={() =>
            openDecision({
              status: "VERIFIED",
              title: `Verify ${incidentCode}`,
              description:
                "Confirm this sighting report as verified based on evidence or patrol corroboration.",
              confirmLabel: "Confirm verification",
              confirmTone: "primary",
              requireNote: false,
              noteLabel: "Verification note",
              notePlaceholder:
                "e.g. Corroborated by sector beat patrol and photograph.",
            })
          }
          className="gs-btn-primary inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-[13px] font-medium disabled:opacity-50"
        >
          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          <span>Verify report</span>
        </button>

        <button
          type="button"
          disabled={currentStatus === "UNDER_REVIEW"}
          onClick={() =>
            openDecision({
              status: "UNDER_REVIEW",
              title: `Mark ${incidentCode} under review`,
              description:
                "Indicate an officer is actively reviewing submitted evidence and nearby logs.",
              confirmLabel: "Start review",
              confirmTone: "primary",
              requireNote: false,
              noteLabel: "Review note",
              notePlaceholder: "Optional officer triage remark...",
            })
          }
          className="gs-btn-secondary inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-[13px] font-medium disabled:opacity-50"
        >
          <Clock className="h-4 w-4 text-info" aria-hidden="true" />
          <span>Mark under review</span>
        </button>

        <button
          type="button"
          disabled={currentStatus === "MORE_INFO_REQUIRED"}
          onClick={() =>
            openDecision({
              status: "MORE_INFO_REQUIRED",
              title: `Request more information (${incidentCode})`,
              description:
                "Specify what additional patrol check or clarification is needed before verification.",
              confirmLabel: "Record info request",
              confirmTone: "primary",
              requireNote: true,
              noteLabel: "Clarification requested",
              notePlaceholder:
                "e.g. Need daytime track check or clarification on village landmark.",
            })
          }
          className="gs-btn-secondary inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-[12px] font-medium disabled:opacity-50"
        >
          <MessageSquarePlus className="h-3.5 w-3.5 text-warning" aria-hidden="true" />
          <span>Request more info</span>
        </button>

        <button
          type="button"
          disabled={currentStatus === "UNABLE_TO_VERIFY"}
          onClick={() =>
            openDecision({
              status: "UNABLE_TO_VERIFY",
              title: `Unable to verify ${incidentCode}`,
              description:
                "Record why submitted evidence or field checks could not confirm elephant activity.",
              confirmLabel: "Mark unable to verify",
              confirmTone: "primary",
              requireNote: true,
              noteLabel: "Reason unable to verify",
              notePlaceholder:
                "e.g. Patrol found no tracks and photo is obscured.",
            })
          }
          className="gs-btn-secondary inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-[12px] font-medium disabled:opacity-50"
        >
          <HelpCircle className="h-3.5 w-3.5 text-text-secondary" aria-hidden="true" />
          <span>Unable to verify</span>
        </button>
      </div>

      <button
        type="button"
        disabled={currentStatus === "REJECTED"}
        onClick={() =>
          openDecision({
            status: "REJECTED",
            title: `Reject report (${incidentCode})`,
            description:
              "Reject invalid, duplicate-spam, or non-wildlife submissions with a documented reason.",
            confirmLabel: "Reject report",
            confirmTone: "danger",
            requireNote: true,
            noteLabel: "Rejection reason",
            notePlaceholder:
              "Required reason (e.g. Misidentified domestic livestock / false report).",
          })
        }
        className="w-full inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-[#ECCACA] bg-[#FBF3F3] px-3 py-2 text-[12px] font-medium text-danger hover:bg-[#F6E6E6] transition-colors disabled:opacity-50"
      >
        <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Reject report</span>
      </button>

      {pendingDecision && (
        <ActionConfirmationDialog
          open={Boolean(pendingDecision)}
          title={pendingDecision.title}
          description={pendingDecision.description}
          confirmLabel={pendingDecision.confirmLabel}
          confirmTone={pendingDecision.confirmTone}
          requireNote={pendingDecision.requireNote}
          noteLabel={pendingDecision.noteLabel}
          notePlaceholder={pendingDecision.notePlaceholder}
          isDemo={isDemo}
          onCancel={() => setPendingDecision(null)}
          onConfirm={handleConfirm}
        />
      )}
    </SurfaceCard>
  );
}

"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, Info, Loader2, Send } from "lucide-react";
import { SurfaceCard } from "@/components/shared/surface-card";
import { useAuth } from "@/hooks/use-auth";
import { useCitizen } from "@/hooks/use-citizen";
import { useLocale } from "@/hooks/use-locale";
import {
  validateFullSightingDraft,
  validateSightingDetailsStep,
} from "@/lib/citizen/validation";
import { getCitizenMessages } from "@/lib/i18n/citizen-messages";
import type { SightingDraft, SubmissionResult } from "@/types";
import { EvidenceUploader } from "./evidence-uploader";
import { LocationCapture } from "./location-capture";
import { ReportReview } from "./report-review";
import { SightingDetails } from "./sighting-details";
import { SubmissionConfirmation } from "./submission-confirmation";
import { VoiceRecorder } from "./voice-recorder";

function getCurrentLocalDateTimeInput(): string {
  const now = new Date();
  const tzOffsetMs = now.getTimezoneOffset() * 60 * 1000;
  return new Date(now.getTime() - tzOffsetMs).toISOString().slice(0, 16);
}

function createInitialDraft(defaultDistrict?: string): SightingDraft {
  return {
    observedAtIso: getCurrentLocalDateTimeInput(),
    elephantCount: "UNKNOWN",
    location: {
      localityName: "",
      districtOrBlock: defaultDistrict ?? "",
      observationDiffersFromCurrentGps: false,
    },
    movementDirection: "UNKNOWN",
    description: "",
    evidence: {},
  };
}

export function SightingReportForm() {
  const { session } = useAuth();
  const { isDemoData, submitSighting } = useCitizen();
  const { locale } = useLocale();
  const messages = getCitizenMessages(locale);

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [draft, setDraft] = useState<SightingDraft>(() =>
    createInitialDraft(session?.user.areaLabel),
  );
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [confirmation, setConfirmation] = useState<SubmissionResult | null>(
    null,
  );

  // Track active object URLs so they are always revoked when unmounting
  const activeUrlsRef = useRef<{ image?: string; video?: string; audio?: string }>({});
  useEffect(() => {
    activeUrlsRef.current = {
      image: draft.evidence.image?.previewUrl,
      video: draft.evidence.video?.previewUrl,
      audio: draft.evidence.audio?.previewUrl,
    };
  }, [
    draft.evidence.image?.previewUrl,
    draft.evidence.video?.previewUrl,
    draft.evidence.audio?.previewUrl,
  ]);

  useEffect(() => {
    return () => {
      if (activeUrlsRef.current.image) {
        URL.revokeObjectURL(activeUrlsRef.current.image);
      }
      if (activeUrlsRef.current.video) {
        URL.revokeObjectURL(activeUrlsRef.current.video);
      }
      if (activeUrlsRef.current.audio) {
        URL.revokeObjectURL(activeUrlsRef.current.audio);
      }
    };
  }, []);

  const clearFieldError = (field: string) => {
    if (fieldErrors[field]) {
      setFieldErrors((prev) => ({ ...prev, [field]: "" }));
    }
  };

  const handleNextFromStep1 = () => {
    const validation = validateSightingDetailsStep(draft);
    setFieldErrors(validation.fieldErrors);
    if (!validation.valid) return;
    setStep(2);
  };

  const handleNextFromStep2 = () => {
    const validation = validateSightingDetailsStep(draft);
    setFieldErrors(validation.fieldErrors);
    if (!validation.valid) return;
    setStep(3);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;

    setSubmitError(null);
    const validation = validateFullSightingDraft(draft);
    setFieldErrors(validation.fieldErrors);
    if (!validation.valid) {
      setStep(1);
      return;
    }

    setSubmitting(true);
    const result = await submitSighting(draft);
    setSubmitting(false);

    if (!result.ok) {
      setSubmitError(result.error.message);
      return;
    }

    if (draft.evidence.image?.previewUrl) {
      URL.revokeObjectURL(draft.evidence.image.previewUrl);
    }
    if (draft.evidence.audio?.previewUrl) {
      URL.revokeObjectURL(draft.evidence.audio.previewUrl);
    }
    setConfirmation(result.data);
  };

  if (confirmation) {
    return (
      <div className="space-y-5">
        <header className="border-b border-border pb-4">
          <p className="text-[13px] font-medium text-primary">
            {messages.dashboard.portalLabel}
          </p>
          <h1 className="mt-1 text-[28px] font-semibold tracking-[-0.02em] text-foreground leading-tight">
            {messages.reportForm.pageTitle}
          </h1>
        </header>
        <SubmissionConfirmation result={confirmation} messages={messages} />
      </div>
    );
  }

  const stepDefinitions = [
    { id: 1 as const, label: messages.reportForm.steps.details },
    { id: 2 as const, label: messages.reportForm.steps.evidenceLocation },
    { id: 3 as const, label: messages.reportForm.steps.reviewSubmit },
  ];

  return (
    <div className="space-y-5 max-w-3xl">
      <header className="border-b border-border pb-4 space-y-2">
        <p className="text-[13px] font-medium text-primary">
          {messages.dashboard.portalLabel}
        </p>
        <h1 className="text-[28px] font-semibold tracking-[-0.02em] text-foreground leading-tight">
          {messages.reportForm.pageTitle}
        </h1>
        <p className="text-[14px] text-text-secondary">
          {messages.reportForm.pageSubtitle}
        </p>

        {isDemoData && (
          <div className="gs-surface-soft inline-flex items-center gap-2 rounded-xl px-3 py-1.5 text-[12px] text-text-secondary">
            <Info className="h-3.5 w-3.5 text-primary shrink-0" aria-hidden="true" />
            <span>{messages.reportForm.demoNotice}</span>
          </div>
        )}
      </header>

      {/* Progressive Step Bar */}
      <nav aria-label="Form progress">
        <ol className="grid grid-cols-3 gap-2">
          {stepDefinitions.map((item) => {
            const isCurrent = step === item.id;
            const isCompleted = step > item.id;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => {
                    if (item.id < step) {
                      setStep(item.id);
                    }
                  }}
                  disabled={item.id > step}
                  aria-current={isCurrent ? "step" : undefined}
                  className={`h-full w-full rounded-xl border px-2.5 sm:px-3 py-2 text-left transition-colors ${
                    isCurrent
                      ? "bg-primary-soft border-[#B7D0BC] text-primary"
                      : isCompleted
                        ? "gs-surface-soft text-foreground hover:border-primary/40"
                        : "bg-surface-secondary/40 border-border-subtle text-text-muted cursor-not-allowed"
                  }`}
                >
                  <div className="text-[11px] font-medium opacity-80">
                    {messages.reportForm.stepPrefix} {item.id}
                  </div>
                  <div className="mt-0.5 text-[11.5px] sm:text-[13px] font-semibold leading-snug">
                    {item.label}
                  </div>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      {/* Active Form Card */}
      <SurfaceCard elevation="raised" padding="lg">
        <form onSubmit={handleSubmit} noValidate className="space-y-6">
          {step === 1 && (
            <SightingDetails
              draft={draft}
              messages={messages}
              fieldErrors={fieldErrors}
              onChange={setDraft}
              onClearError={clearFieldError}
            />
          )}

          {step === 2 && (
            <div className="space-y-6">
              <h2 className="text-[17px] font-semibold text-foreground">
                {messages.reportForm.evidence.sectionTitle}
              </h2>

              <EvidenceUploader
                image={draft.evidence.image}
                video={draft.evidence.video}
                messages={messages}
                onSelectImage={(image) =>
                  setDraft((prev) => ({
                    ...prev,
                    evidence: { ...prev.evidence, image },
                  }))
                }
                onSelectVideo={(video) =>
                  setDraft((prev) => ({
                    ...prev,
                    evidence: { ...prev.evidence, video },
                  }))
                }
              />

              <div className="border-t border-border-subtle pt-5">
                <VoiceRecorder
                  audio={draft.evidence.audio}
                  messages={messages}
                  onChangeAudio={(audio) =>
                    setDraft((prev) => ({
                      ...prev,
                      evidence: { ...prev.evidence, audio },
                    }))
                  }
                />
              </div>

              <div className="border-t border-border-subtle pt-5">
                <LocationCapture
                  location={draft.location}
                  messages={messages}
                  localityError={fieldErrors.localityName}
                  onClearLocalityError={() => clearFieldError("localityName")}
                  onChangeLocation={(location) =>
                    setDraft((prev) => ({ ...prev, location }))
                  }
                />
              </div>
            </div>
          )}

          {step === 3 && (
            <ReportReview
              draft={draft}
              messages={messages}
              onEditStep={(target) => setStep(target)}
            />
          )}

          {submitError && (
            <div
              role="alert"
              className="rounded-xl border border-[#ECCACA] bg-[#F9EAEA] p-3.5 text-[13px] font-medium text-[#8E2B2B] dark:border-danger/35 dark:bg-danger/15 dark:text-[#F49B9E]"
            >
              {submitError}
            </div>
          )}

          {/* Navigation Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle pt-4">
            <div>
              {step > 1 && (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setStep(step === 3 ? 2 : 1)}
                  className="gs-btn-secondary inline-flex min-h-[42px] items-center gap-2 rounded-xl px-4 py-2 text-[13px] font-medium"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  <span>{messages.reportForm.backButton}</span>
                </button>
              )}
            </div>

            <div>
              {step === 1 && (
                <button
                  type="button"
                  onClick={handleNextFromStep1}
                  className="gs-btn-primary inline-flex min-h-[42px] items-center gap-2 rounded-xl px-5 py-2 text-[13px] font-medium"
                >
                  <span>{messages.reportForm.nextButton}</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              )}

              {step === 2 && (
                <button
                  type="button"
                  onClick={handleNextFromStep2}
                  className="gs-btn-primary inline-flex min-h-[42px] items-center gap-2 rounded-xl px-5 py-2 text-[13px] font-medium"
                >
                  <span>{messages.reportForm.nextButton}</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              )}

              {step === 3 && (
                <button
                  type="submit"
                  disabled={submitting}
                  className="gs-btn-primary inline-flex min-h-[44px] items-center gap-2 rounded-xl px-5 py-2.5 text-[14px] font-medium disabled:opacity-70"
                >
                  {submitting ? (
                    <>
                      <Loader2
                        className="h-4 w-4 animate-spin"
                        aria-hidden="true"
                      />
                      <span>{messages.reportForm.submittingButton}</span>
                    </>
                  ) : (
                    <>
                      <Send className="h-4 w-4" aria-hidden="true" />
                      <span>{messages.reportForm.submitButton}</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        </form>
      </SurfaceCard>
    </div>
  );
}

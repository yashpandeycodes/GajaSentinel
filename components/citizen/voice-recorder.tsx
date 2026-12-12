"use client";

import { useEffect, useRef, useState } from "react";
import { Mic, RotateCcw, Square, Trash2 } from "lucide-react";
import type { CitizenMessages } from "@/lib/i18n/citizen-messages";
import { CITIZEN_UPLOAD_CONFIG } from "@/lib/citizen/validation";
import type { SightingVoiceEvidence } from "@/types";

interface VoiceRecorderProps {
  audio?: SightingVoiceEvidence;
  messages: CitizenMessages;
  onChangeAudio: (audio: SightingVoiceEvidence | undefined) => void;
}

type RecorderStatus =
  | "idle"
  | "recording"
  | "recorded"
  | "denied"
  | "unsupported"
  | "error";

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function VoiceRecorder({
  audio,
  messages,
  onChangeAudio,
}: VoiceRecorderProps) {
  const [recorderStatus, setRecorderStatus] = useState<RecorderStatus>(
    audio ? "recorded" : "idle",
  );
  const [elapsedSeconds, setElapsedSeconds] = useState(
    audio?.durationSeconds ?? 0,
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const elapsedRef = useRef(0);

  const stopTracks = () => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
  };

  const clearTimer = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      clearTimer();
      if (
        mediaRecorderRef.current &&
        mediaRecorderRef.current.state !== "inactive"
      ) {
        mediaRecorderRef.current.stop();
      }
      stopTracks();
    };
  }, []);

  const stopRecording = () => {
    clearTimer();
    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state !== "inactive"
    ) {
      mediaRecorderRef.current.stop();
    }
    stopTracks();
  };

  const startRecording = async () => {
    setErrorMessage(null);

    if (
      typeof window === "undefined" ||
      typeof MediaRecorder === "undefined" ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      setRecorderStatus("unsupported");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      chunksRef.current = [];
      elapsedRef.current = 0;
      setElapsedSeconds(0);

      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        stopTracks();
        clearTimer();

        if (chunksRef.current.length === 0) {
          setRecorderStatus("idle");
          return;
        }

        const mimeType = recorder.mimeType || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: mimeType });
        if (audio?.previewUrl) {
          URL.revokeObjectURL(audio.previewUrl);
        }
        const previewUrl = URL.createObjectURL(blob);
        const durationSeconds = Math.max(1, elapsedRef.current);

        onChangeAudio({
          blob,
          previewUrl,
          durationSeconds,
          mimeType,
        });
        setRecorderStatus("recorded");
      };

      recorder.start();
      setRecorderStatus("recording");

      timerRef.current = setInterval(() => {
        elapsedRef.current += 1;
        setElapsedSeconds(elapsedRef.current);
        if (elapsedRef.current >= CITIZEN_UPLOAD_CONFIG.maxVoiceDurationSeconds) {
          stopRecording();
        }
      }, 1000);
    } catch (err) {
      stopTracks();
      clearTimer();
      const errorName = err instanceof Error ? err.name : "";
      if (
        errorName === "NotAllowedError" ||
        errorName === "PermissionDeniedError"
      ) {
        setRecorderStatus("denied");
      } else {
        setRecorderStatus("error");
        setErrorMessage(messages.reportForm.evidence.voiceUnsupported);
      }
    }
  };

  const handleDelete = () => {
    if (audio?.previewUrl) {
      URL.revokeObjectURL(audio.previewUrl);
    }
    onChangeAudio(undefined);
    setElapsedSeconds(0);
    setRecorderStatus("idle");
    setErrorMessage(null);
  };

  return (
    <div className="space-y-3">
      <div>
        <h3 className="text-[15px] font-semibold text-foreground">
          {messages.reportForm.evidence.voiceTitle}
        </h3>
        <p className="mt-0.5 text-[12px] text-text-secondary">
          {messages.reportForm.evidence.voiceSubtitle}
        </p>
      </div>

      <div className="gs-surface-soft rounded-2xl p-4 space-y-3">
        {recorderStatus === "unsupported" && (
          <p role="status" className="text-[13px] text-text-secondary">
            {messages.reportForm.evidence.voiceUnsupported}
          </p>
        )}

        {recorderStatus === "denied" && (
          <div role="alert" className="space-y-1.5">
            <p className="text-[13px] font-medium text-warning">
              {messages.reportForm.evidence.voicePermissionDenied}
            </p>
            <p className="text-[12px] text-text-muted">
              {messages.reportForm.evidence.voiceTextAlternativeNote}
            </p>
          </div>
        )}

        {errorMessage && (
          <p role="alert" className="text-[13px] text-danger font-medium">
            {errorMessage}
          </p>
        )}

        {!audio && recorderStatus !== "recording" && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={startRecording}
              className="gs-btn-secondary inline-flex min-h-[42px] items-center gap-2 rounded-xl px-4 py-2 text-[13px] font-medium"
            >
              <Mic className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>{messages.reportForm.evidence.voiceStartButton}</span>
            </button>
            <span className="text-[12px] text-text-muted">
              {messages.reportForm.evidence.voiceTextAlternativeNote}
            </span>
          </div>
        )}

        {recorderStatus === "recording" && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span
                className="h-2.5 w-2.5 rounded-full bg-danger"
                aria-hidden="true"
              />
              <span className="font-mono text-[14px] font-medium text-foreground gs-tabular">
                {formatDuration(elapsedSeconds)}
              </span>
            </div>

            <button
              type="button"
              onClick={stopRecording}
              className="gs-btn-primary inline-flex min-h-[42px] items-center gap-2 rounded-xl px-4 py-2 text-[13px] font-medium"
            >
              <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
              <span>{messages.reportForm.evidence.voiceStopButton}</span>
            </button>
          </div>
        )}

        {audio && recorderStatus !== "recording" && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-[12px] font-medium text-text-secondary gs-tabular">
                Duration: {formatDuration(audio.durationSeconds)}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    handleDelete();
                    void startRecording();
                  }}
                  className="gs-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[12px] font-medium"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {messages.reportForm.evidence.voiceRecordAgainButton}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={handleDelete}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#ECCACA] bg-[#F9EAEA] px-3 py-1.5 text-[12px] font-medium text-danger hover:bg-[#F4DFDF] transition-colors"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{messages.reportForm.evidence.voiceDeleteButton}</span>
                </button>
              </div>
            </div>

            <audio
              controls
              src={audio.previewUrl}
              className="w-full h-10"
              aria-label="Recorded sighting voice description"
            />
          </div>
        )}
      </div>
    </div>
  );
}

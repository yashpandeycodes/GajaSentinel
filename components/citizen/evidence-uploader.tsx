"use client";

import { useRef, useState, type ChangeEvent, type DragEvent } from "react";
import {
  AlertTriangle,
  Camera,
  ImagePlus,
  RefreshCw,
  Trash2,
  Video,
} from "lucide-react";
import type { CitizenMessages } from "@/lib/i18n/citizen-messages";
import { validateImageFile, validateVideoFile } from "@/lib/citizen/validation";
import type { SightingImageEvidence, SightingVideoEvidence } from "@/types";

interface EvidenceUploaderProps {
  image?: SightingImageEvidence;
  video?: SightingVideoEvidence;
  messages: CitizenMessages;
  onSelectImage: (image: SightingImageEvidence | undefined) => void;
  onSelectVideo?: (video: SightingVideoEvidence | undefined) => void;
}

export function EvidenceUploader({
  image,
  video,
  messages,
  onSelectImage,
  onSelectVideo,
}: EvidenceUploaderProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const [dragActive, setDragActive] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [videoError, setVideoError] = useState<string | null>(null);

  const handleFile = (file: File | undefined) => {
    if (!file) return;

    const validationError = validateImageFile(file);
    if (validationError) {
      setUploadError(validationError);
      return;
    }

    setUploadError(null);
    if (image?.previewUrl) {
      URL.revokeObjectURL(image.previewUrl);
    }

    const previewUrl = URL.createObjectURL(file);
    onSelectImage({
      file,
      previewUrl,
      fileName: file.name,
      fileSizeBytes: file.size,
      mimeType: file.type,
    });
  };

  const handleInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    handleFile(file);
    event.target.value = "";
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragActive(false);
    const file = event.dataTransfer.files?.[0];
    handleFile(file);
  };

  const handleRemove = () => {
    setUploadError(null);
    if (image?.previewUrl) {
      URL.revokeObjectURL(image.previewUrl);
    }
    onSelectImage(undefined);
  };

  const formatFileSize = (bytes: number): string => {
    if (bytes < 1024 * 1024) {
      return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    }
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <div className="space-y-3">
      <h3 className="text-[15px] font-semibold text-foreground">
        {messages.reportForm.evidence.photoTitle}
      </h3>

      {/* Mandatory Safe Distance Guidance */}
      <div className="flex items-start gap-2.5 rounded-xl border border-[#EAD7B1] bg-[#FBF7EE] p-3 text-[12px] text-[#7D5112] leading-snug">
        <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
        <span>{messages.reportForm.evidence.photoSafetyBanner}</span>
      </div>

      {/* Hidden File Inputs (Gallery/File + Mobile Camera Capture) */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={handleInputChange}
        className="sr-only"
        aria-label={messages.reportForm.evidence.photoSelectButton}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        capture="environment"
        onChange={handleInputChange}
        className="sr-only"
        aria-label={messages.reportForm.evidence.photoCameraButton}
      />

      {!image ? (
        <div
          onDragOver={(event) => {
            event.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={handleDrop}
          className={`rounded-2xl border border-dashed p-5 text-center transition-colors ${
            dragActive
              ? "border-primary bg-primary-soft/50"
              : "border-border bg-surface-secondary/50"
          }`}
        >
          <ImagePlus
            className="mx-auto h-6 w-6 text-text-secondary"
            aria-hidden="true"
          />
          <p className="mt-2 text-[13px] font-medium text-foreground">
            {messages.reportForm.evidence.photoDropPrompt}
          </p>
          <p className="mt-1 text-[12px] text-text-muted">
            {messages.reportForm.evidence.photoConstraints}
          </p>

          <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="gs-btn-secondary inline-flex min-h-[40px] items-center gap-2 rounded-xl px-3.5 py-2 text-[13px] font-medium"
            >
              <ImagePlus className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>{messages.reportForm.evidence.photoSelectButton}</span>
            </button>

            <button
              type="button"
              onClick={() => cameraInputRef.current?.click()}
              className="gs-btn-secondary inline-flex min-h-[40px] items-center gap-2 rounded-xl px-3.5 py-2 text-[13px] font-medium"
            >
              <Camera className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>{messages.reportForm.evidence.photoCameraButton}</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="gs-surface-soft rounded-2xl p-3.5 space-y-3">
          <div className="overflow-hidden rounded-xl border border-border bg-surface">
            {/* Temporary local blob preview URL */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={image.previewUrl}
              alt="Selected sighting photograph preview"
              className="max-h-60 w-full object-contain bg-[#EEF1EA]"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
            <div className="min-w-0">
              <p className="truncate font-medium text-foreground">
                {image.fileName}
              </p>
              <p className="text-text-muted gs-tabular">
                {formatFileSize(image.fileSizeBytes)}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="gs-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[12px] font-medium"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{messages.reportForm.evidence.photoReplaceButton}</span>
              </button>

              <button
                type="button"
                onClick={handleRemove}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#ECCACA] bg-[#F9EAEA] px-3 py-1.5 text-[12px] font-medium text-danger hover:bg-[#F4DFDF] transition-colors"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{messages.reportForm.evidence.photoRemoveButton}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {uploadError && (
        <p role="alert" className="text-[12px] font-medium text-danger">
          {uploadError}
        </p>
      )}

      {onSelectVideo ? (
        <div className="border-t border-border-subtle pt-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-[14px] font-semibold text-foreground">
                Short Video Clip (Optional)
              </h4>
              <p className="text-[12px] text-text-muted">
                MP4, WebM, or MOV up to 25 MB (only record from a safe distance).
              </p>
            </div>

            <input
              ref={videoInputRef}
              type="file"
              accept="video/mp4,video/webm,video/quicktime"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (!file) return;
                const err = validateVideoFile(file);
                if (err) {
                  setVideoError(err);
                  return;
                }
                setVideoError(null);
                if (video?.previewUrl) {
                  URL.revokeObjectURL(video.previewUrl);
                }
                onSelectVideo({
                  file,
                  previewUrl: URL.createObjectURL(file),
                  fileName: file.name,
                  fileSizeBytes: file.size,
                  mimeType: file.type,
                });
              }}
              className="sr-only"
              aria-label="Select sighting video clip"
            />

            {!video ? (
              <button
                type="button"
                onClick={() => videoInputRef.current?.click()}
                className="gs-btn-secondary inline-flex min-h-9 items-center gap-2 rounded-xl px-3.5 py-1.5 text-[12px] font-medium"
              >
                <Video className="h-4 w-4 text-primary" aria-hidden="true" />
                <span>Attach Video Clip</span>
              </button>
            ) : null}
          </div>

          {video ? (
            <div className="gs-surface-soft rounded-2xl p-3 space-y-2">
              <video
                controls
                src={video.previewUrl}
                className="max-h-52 w-full rounded-xl bg-black/80"
              />
              <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                <span className="truncate font-medium text-foreground">
                  {video.fileName} ({formatFileSize(video.fileSizeBytes)})
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setVideoError(null);
                    URL.revokeObjectURL(video.previewUrl);
                    onSelectVideo(undefined);
                  }}
                  className="inline-flex items-center gap-1 rounded-xl border border-[#ECCACA] bg-[#F9EAEA] px-2.5 py-1 text-[12px] font-medium text-danger"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Remove Video</span>
                </button>
              </div>
            </div>
          ) : null}

          {videoError && (
            <p role="alert" className="text-[12px] font-medium text-danger">
              {videoError}
            </p>
          )}
        </div>
      ) : null}
    </div>
  );
}

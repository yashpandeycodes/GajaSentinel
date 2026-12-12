"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, X } from "lucide-react";

interface ActionConfirmationDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  confirmTone?: "primary" | "danger";
  requireNote?: boolean;
  noteLabel?: string;
  notePlaceholder?: string;
  isDemo?: boolean;
  onCancel: () => void;
  onConfirm: (note: string) => Promise<void> | void;
}

export function ActionConfirmationDialog({
  open,
  title,
  description,
  confirmLabel,
  confirmTone = "primary",
  requireNote = false,
  noteLabel = "Officer note",
  notePlaceholder = "Add supporting context or verification rationale...",
  isDemo = false,
  onCancel,
  onConfirm,
}: ActionConfirmationDialogProps) {
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onCancel();
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open, onCancel]);

  if (!open) return null;

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (requireNote && note.trim().length < 6) {
      setError("Provide a clear reason (at least 6 characters) before confirming.");
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      await onConfirm(note.trim());
      setNote("");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-action-title"
    >
      <div className="gs-surface-raised w-full max-w-md rounded-2xl p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3
              id="confirm-action-title"
              className="text-[17px] font-semibold text-foreground"
            >
              {title}
            </h3>
            <p className="mt-1 text-[13px] text-text-secondary leading-relaxed">
              {description}
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close dialog"
            className="gs-btn-secondary flex h-8 w-8 shrink-0 items-center justify-center rounded-xl"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {isDemo && (
          <div className="flex items-start gap-2 rounded-xl border border-border bg-surface-secondary/75 px-3 py-2 text-[12px] text-text-secondary">
            <AlertTriangle
              className="h-3.5 w-3.5 text-warning shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <span>
              Demo Mode: Updates shared local state only. No messages are sent to
              citizens or authorities.
            </span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label
              htmlFor="action-confirm-note"
              className="block text-[13px] font-medium text-foreground mb-1"
            >
              {noteLabel}{" "}
              {requireNote ? (
                <span className="text-danger">*</span>
              ) : (
                <span className="text-text-muted font-normal">(optional)</span>
              )}
            </label>
            <textarea
              id="action-confirm-note"
              rows={3}
              value={note}
              onChange={(event) => {
                setError(null);
                setNote(event.target.value);
              }}
              placeholder={notePlaceholder}
              className="gs-surface-recessed w-full rounded-xl p-3 text-[13px] text-foreground placeholder:text-text-muted"
            />
          </div>

          {error && (
            <p role="alert" className="text-[12px] font-medium text-danger">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={onCancel}
              disabled={submitting}
              className="gs-btn-secondary rounded-xl px-4 py-2 text-[13px] font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className={`rounded-xl px-4 py-2 text-[13px] font-medium transition-colors ${
                confirmTone === "danger"
                  ? "bg-danger text-white hover:bg-[#a93333] shadow-floating"
                  : "gs-btn-primary"
              }`}
            >
              {submitting ? "Updating..." : confirmLabel}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

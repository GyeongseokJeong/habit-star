"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, BellRing } from "lucide-react";

export type ConfirmDialogProps = {
  title: string;
  description: ReactNode;
  cancelLabel: string;
  confirmLabel: string;
  onCancel: () => void;
  onConfirm: () => void;
  busy?: boolean;
  confirmTone?: "danger" | "neutral";
  /** Non-destructive opt-in can use the confirmation as the primary action. */
  primaryAction?: "cancel" | "confirm";
  icon?: "alert" | "bell" | "none";
  /** Optional artwork or other visual context, before the explanation. */
  preview?: ReactNode;
  layout?: "stacked" | "side-by-side";
  /** Read the explanation first on non-destructive permission invitations. */
  initialFocus?: "cancel" | "heading";
};

/**
 * Shared Starlit Warmth confirmation. showModal() places this above an
 * existing dialog without moving the editor, changing scroll, or allowing
 * interaction with the underlying page.
 *
 * Cancelling via Escape, Android Back or tapping outside never confirms.
 * All destructive actions require the explicit confirm button.
 */
export function ConfirmDialog({
  title,
  description,
  cancelLabel,
  confirmLabel,
  onCancel,
  onConfirm,
  busy = false,
  confirmTone = "danger",
  primaryAction = "cancel",
  icon = "alert",
  preview,
  layout = "stacked",
  initialFocus = "cancel",
}: ConfirmDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    const previouslyFocused = document.activeElement;
    dialog?.showModal();
    (initialFocus === "heading" ? headingRef : cancelRef).current?.focus({ preventScroll: true });
    return () => {
      if (dialog?.open) dialog.close();
      if (previouslyFocused instanceof HTMLElement && previouslyFocused.isConnected) {
        previouslyFocused.focus({ preventScroll: true });
      }
    };
  }, []);

  // Portalling inside the app retains its light/dark design tokens.
  const portalTarget = typeof document === "undefined"
    ? null
    : document.querySelector<HTMLElement>(".byeolharu") ?? document.body;
  if (!portalTarget) return null;

  const cancelButton = (
    <button
      ref={cancelRef}
      type="button"
      className={primaryAction === "cancel" ? "primary full" : "text-button full byeolharu-confirm-action is-neutral"}
      data-confirm-cancel
      disabled={busy}
      onClick={onCancel}
    >{cancelLabel}</button>
  );
  const confirmButton = (
    <button
      type="button"
      className={primaryAction === "confirm"
        ? "primary full"
        : "text-button full byeolharu-confirm-action" + (confirmTone === "neutral" ? " is-neutral" : "")}
      disabled={busy}
      onClick={onConfirm}
    >{busy ? "처리 중…" : confirmLabel}</button>
  );

  return createPortal(
    <dialog
      ref={dialogRef}
      className={"byeolharu-confirm-dialog" + (initialFocus === "heading" ? " is-permission-opt-in" : "") + (layout === "side-by-side" ? " is-side-by-side" : "")}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      aria-busy={busy}
      onCancel={(event) => {
        // React portal events bubble through the logical parent Modal even
        // though the native dialogs are top-layer siblings. Stop propagation
        // or one Escape can close both the confirmation and its editor.
        event.preventDefault();
        event.stopPropagation();
        if (!busy) onCancel();
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current && !busy) onCancel();
      }}
    >
      <div className="byeolharu-confirm-dialog-content">
        <div className="byeolharu-confirm-dialog-heading">
          {icon !== "none" && (icon === "bell" ? <BellRing size={20} aria-hidden="true" /> : <AlertCircle size={20} aria-hidden="true" />)}
          <h2 id={titleId} ref={headingRef} tabIndex={initialFocus === "heading" ? -1 : undefined}>{title}</h2>
        </div>
        {preview}
        <p id={descriptionId}>{description}</p>
        <div className="byeolharu-confirm-dialog-actions">
          {primaryAction === "confirm" && layout === "stacked" ? <>{confirmButton}{cancelButton}</> : <>{cancelButton}{confirmButton}</>}
        </div>
      </div>
    </dialog>,
    portalTarget,
  );
}

export function UnsavedChangesPrompt({ onContinue, onDiscard }: {
  onContinue: () => void;
  onDiscard: () => void;
}) {
  return (
    <ConfirmDialog
      title="저장하지 않고 나갈까요?"
      description="작성 중인 변경사항이 사라져요."
      cancelLabel="계속 작성"
      confirmLabel="변경사항 버리기"
      onCancel={onContinue}
      onConfirm={onDiscard}
    />
  );
}

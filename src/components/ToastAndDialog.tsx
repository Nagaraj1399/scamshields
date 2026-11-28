import React from "react";
import { AlertTriangle, CheckCircle2, Info, X } from "lucide-react";

export interface ToastMessage {
  id: number;
  text: string;
  tone?: "success" | "error" | "info";
}

export const ToastBanner: React.FC<{
  toast: ToastMessage | null;
  onDismiss: () => void;
}> = ({ toast, onDismiss }) => {
  if (!toast) return null;
  const Icon =
    toast.tone === "error"
      ? AlertTriangle
      : toast.tone === "success"
        ? CheckCircle2
        : Info;

  const toneStyle =
    toast.tone === "error"
      ? {
          shell:
            "bg-[#13162F]/88 text-[#F2F5FF] border border-[#FF4D5E]/45 shadow-[0_14px_36px_rgba(3,4,10,0.75),0_0_28px_rgba(255,77,94,0.3)]",
          edge: "bg-[#FF4D5E] shadow-[0_0_16px_rgba(255,77,94,0.9)]",
          icon: "text-[#FF4D5E]",
        }
      : toast.tone === "success"
        ? {
            shell:
              "bg-[#13162F]/88 text-[#F2F5FF] border border-[#22D39A]/45 shadow-[0_14px_36px_rgba(3,4,10,0.75),0_0_28px_rgba(34,211,154,0.28)]",
            edge: "bg-[#22D39A] shadow-[0_0_16px_rgba(34,211,154,0.9)]",
            icon: "text-[#22D39A]",
          }
        : {
            shell:
              "bg-[#13162F]/88 text-[#F2F5FF] border border-[#2F5BFF]/45 shadow-[0_14px_36px_rgba(3,4,10,0.75),0_0_28px_rgba(47,91,255,0.3)]",
            edge: "bg-[#2F5BFF] shadow-[0_0_16px_rgba(47,91,255,0.9)]",
            icon: "text-[#87B9DB]",
          };

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed bottom-20 left-1/2 -translate-x-1/2 z-50 max-w-md w-[calc(100%-2rem)] rounded-2xl pl-5 pr-3.5 py-3.5 backdrop-blur-xl overflow-hidden flex items-center justify-between gap-3 ss-enter ${toneStyle.shell}`}
    >
      <span
        aria-hidden="true"
        className={`absolute left-0 top-0 bottom-0 w-1.5 ${toneStyle.edge}`}
      />
      <div className="flex items-center gap-2.5 text-sm font-semibold">
        <Icon className={`w-5 h-5 shrink-0 ${toneStyle.icon}`} />
        <span>{toast.text}</span>
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss notification"
        className="p-1.5 rounded-lg text-[#A9B6D3] hover:text-[#F2F5FF] hover:bg-white/10 shrink-0 transition-colors"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
};

export const ConfirmDialog: React.FC<{
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}> = ({
  open,
  title,
  description,
  confirmLabel,
  destructive = false,
  busy = false,
  onCancel,
  onConfirm,
}) => {
  if (!open) return null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#03040A]/80 backdrop-blur-md p-4"
    >
      <div
        className={`relative overflow-hidden w-full max-w-md ss-card pl-7 pr-6 py-6 space-y-4 ss-enter ${
          destructive
            ? "border-[#FF4D5E]/50 shadow-[0_20px_48px_rgba(3,4,10,0.8),0_0_32px_rgba(255,77,94,0.28)]"
            : "border-[#2F5BFF]/50 shadow-[0_20px_48px_rgba(3,4,10,0.8),0_0_32px_rgba(47,91,255,0.28)]"
        }`}
      >
        <span
          aria-hidden="true"
          className={`absolute left-0 top-0 bottom-0 w-1.5 ${
            destructive
              ? "bg-[#FF4D5E] shadow-[0_0_18px_rgba(255,77,94,0.9)]"
              : "bg-[#2F5BFF] shadow-[0_0_18px_rgba(47,91,255,0.9)]"
          }`}
        />
        <h3
          id="confirm-dialog-title"
          className="font-display text-xl font-bold text-[#F2F5FF]"
        >
          {title}
        </h3>
        <p className="text-base text-[#A9B6D3] leading-relaxed">
          {description}
        </p>
        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="ss-btn-ghost min-h-[44px] px-4 text-sm"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={`min-h-[44px] px-5 text-sm ${
              destructive ? "ss-btn-danger" : "ss-btn-primary"
            }`}
          >
            {busy ? "Working..." : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

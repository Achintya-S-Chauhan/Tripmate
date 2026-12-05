import React from 'react';
import { CheckCircle2, AlertTriangle, Info, XCircle, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';

export default function ToastContainer() {
  const { toasts, removeToast } = useApp();

  if (!toasts.length) return null;

  return (
    <div
      className="fixed bottom-24 md:bottom-5 right-3 sm:right-5 left-3 sm:left-auto z-[9999] flex flex-col gap-2 sm:max-w-sm sm:w-full pointer-events-none"
      role="status"
      aria-live="polite"
    >
      {toasts.map((toast) => {
        const isSuccess = toast.type === 'success';
        const isWarning = toast.type === 'warning';
        const isError = toast.type === 'error';

        return (
          <div
            key={toast.id}
            className={`pointer-events-auto rounded-xl p-3.5 border border-l-4 shadow-travel-elevated backdrop-blur-md flex items-start gap-3 transition-all duration-200 animate-slide-up bg-travel-card/95 text-travel-primary ${
              isSuccess
                ? 'border-travel border-l-[var(--color-success)]'
                : isWarning
                ? 'border-travel border-l-[var(--color-warning)]'
                : isError
                ? 'border-travel border-l-[var(--color-error)]'
                : 'border-travel border-l-[var(--accent-primary)]'
            }`}
          >
            <div className="shrink-0 mt-0.5">
              {isSuccess && <CheckCircle2 className="w-4 h-4 text-travel-success" />}
              {isWarning && <AlertTriangle className="w-4 h-4 text-travel-warning" />}
              {isError && <XCircle className="w-4 h-4 text-travel-error" />}
              {!isSuccess && !isWarning && !isError && <Info className="w-4 h-4 text-travel-accent" />}
            </div>

            <div className="flex-1 min-w-0">
              <h5 className="text-xs font-bold leading-tight text-travel-primary">{toast.title}</h5>
              <p className="text-[11px] text-travel-secondary mt-0.5 leading-snug">{toast.message}</p>
            </div>

            <button
              type="button"
              onClick={() => removeToast(toast.id)}
              aria-label="Dismiss notification"
              className="shrink-0 text-travel-muted hover:text-travel-primary p-1 rounded-md transition"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

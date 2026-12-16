"use client";
import { createContext, useCallback, useContext, useState } from "react";
import { CheckCircle2, AlertCircle, X } from "lucide-react";

type Toast = { id: number; kind: "success" | "error"; message: string };
const ToastContext = createContext<(kind: Toast["kind"], message: string) => void>(() => {});

/** "Saved" and error messages that pop up at the bottom of the screen and fade on their own. */
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((kind: Toast["kind"], message: string) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-2), { id, kind, message }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === "error" ? 6000 : 3000);
  }, []);
  return (
    <ToastContext.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[60] flex flex-col items-center gap-2 px-4" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} role={t.kind === "error" ? "alert" : "status"} data-testid="toast" className="pointer-events-auto flex max-w-md animate-toast-in items-center gap-2.5 rounded-xl bg-ink px-4 py-3 text-[13px] text-white shadow-popover">
            {t.kind === "success" ? <CheckCircle2 className="h-4 w-4 shrink-0 text-[#4ADE80]" /> : <AlertCircle className="h-4 w-4 shrink-0 text-[#F87171]" />}
            <span>{t.message}</span>
            <button onClick={() => setToasts((all) => all.filter((x) => x.id !== t.id))} className="ml-1 text-[#8A93A6] hover:text-white" aria-label="Dismiss"><X className="h-3.5 w-3.5" /></button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const push = useContext(ToastContext);
  return { success: (m: string) => push("success", m), error: (m: string) => push("error", m) };
}

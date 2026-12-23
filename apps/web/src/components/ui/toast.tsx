"use client";

import {
  createContext,
  useEffect,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { AnimatePresence, motion } from "framer-motion";
import { createPortal } from "react-dom";
import { enter, spring } from "@/lib/motion";
import { DrawnCheck } from "@/components/motion/drawn-check";
import { AlertTriangle, Info, X } from "lucide-react";

type ToastType = "success" | "error" | "info";

type ToastItem = {
  id: string;
  message: string;
  type: ToastType;
};

type ToastContextValue = {
  addToast: (message: string, type: ToastType) => void;
};

const ToastContext = createContext<ToastContextValue | null>(null);

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error("useToast must be used within ToastProvider");
  }
  return context;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const removeToast = useCallback((id: string) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const addToast = useCallback(
    (message: string, type: ToastType) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      setToasts((current) => {
        const next = [...current, { id, message, type }];
        return next.slice(-4);
      });

      // Errors stay until dismissed so nobody misses them.
      if (type !== "error") window.setTimeout(() => removeToast(id), 3500);
    },
    [removeToast],
  );

  const value = useMemo(() => ({ addToast }), [addToast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      {mounted
        ? createPortal(
            <div className="fixed bottom-4 right-4 z-[60] flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-3 md:w-full">
              <AnimatePresence mode="popLayout">
              {toasts.map((toast) => {
                const styles = {
                  success:
                    "border-emerald-500/40 text-emerald-200 bg-emerald-900/80",
                  error: "border-red-500/40 text-red-200 bg-red-900/80",
                  info: "border-ice/40 text-ice bg-panel/90",
                }[toast.type];
                const Icon = {
                  success: DrawnCheck,
                  error: AlertTriangle,
                  info: Info,
                }[toast.type];

                return (
                    <motion.div
                    layout
                    {...enter}
                    transition={spring}
                    key={toast.id}
                    role={toast.type === "error" ? "alert" : "status"}
                    className={`flex items-start gap-3 rounded-[1.25rem] border px-4 py-3 text-sm shadow-glass backdrop-blur-xl transition-all duration-200 glass-modal ${styles}`}
                  >
                    <Icon className="mt-0.5 size-4 shrink-0" />
                    <p className="flex-1">{toast.message}</p>
                    <button
                      type="button"
                      aria-label="Dismiss notification"
                      className="text-current/80 transition hover:text-current"
                      onClick={() => removeToast(toast.id)}
                    >
                      <X className="size-4" />
                    </button>
                  </motion.div>
                );
                })}
              </AnimatePresence>
            </div>,
            document.body,
          )
        : null}
    </ToastContext.Provider>
  );
}

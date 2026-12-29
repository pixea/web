"use client";

import * as React from "react";
import * as RadixToast from "@radix-ui/react-toast";
import { XMarkIcon } from "@heroicons/react/24/solid";
import {
  CheckCircleIcon,
  ExclamationTriangleIcon,
  InformationCircleIcon,
  XCircleIcon,
} from "@heroicons/react/24/solid";
import { useTranslations } from "next-intl";
import type { ActionState } from "@/lib/utils";

export type ToastType = "error" | "success" | "warning" | "info";

export type ToastInput = {
  type?: ToastType;
  message: string;
};

type ToastItem = ToastInput & { id: string };

const ToastContext = React.createContext<{
  show: (toast: ToastInput) => void;
} | null>(null);

export function useToast() {
  const context = React.useContext(ToastContext);
  if (!context) throw new Error("ToastProvider is missing");
  return context;
}

export function useToastAfter(
  pending: boolean,
  notify: () => ToastInput | null,
) {
  const { show } = useToast();
  const notifyRef = React.useRef(notify);
  const wasPending = React.useRef(false);
  React.useEffect(() => {
    notifyRef.current = notify;
  });
  React.useEffect(() => {
    if (wasPending.current && !pending) {
      const next = notifyRef.current();
      if (next?.message) show(next);
    }
    wasPending.current = pending;
  }, [pending, show]);
}

export function useActionToast(state: ActionState) {
  const t = useTranslations("Common");
  const { show } = useToast();
  React.useEffect(() => {
    if (!state.result) return;
    const detail = t.has(`message.${state.message}`)
      ? t(`message.${state.message}`)
      : t.has(state.message)
        ? t(state.message)
        : t("message.error");
    show({
      type: state.result === "info" ? "info" : state.result,
      message: detail,
    });
  }, [state, show, t]);
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const t = useTranslations("Common");
  const [toasts, setToasts] = React.useState<ToastItem[]>([]);
  const show = React.useCallback((toast: ToastInput) => {
    setToasts((current) => [
      ...current,
      { id: crypto.randomUUID(), type: toast.type ?? "info", ...toast },
    ]);
  }, []);
  const value = React.useMemo(() => ({ show }), [show]);

  return (
    <ToastContext.Provider value={value}>
      <RadixToast.Provider swipeDirection="right" duration={5000}>
        {children}
        {toasts.map((toast) => (
          <Toast
            key={toast.id}
            type={toast.type}
            message={toast.message}
            close={t("close")}
            onOpenChange={(open) => {
              if (open) return;
              setToasts((current) =>
                current.filter((item) => item.id !== toast.id),
              );
            }}
          />
        ))}
        <RadixToast.Viewport className="toast-viewport" />
      </RadixToast.Provider>
    </ToastContext.Provider>
  );
}

function Toast({
  type = "info",
  message,
  close,
  onOpenChange,
}: {
  type?: ToastType;
  message: string;
  close: string;
  onOpenChange?: (open: boolean) => void;
}) {
  const Icon =
    type === "error"
      ? XCircleIcon
      : type === "success"
        ? CheckCircleIcon
        : type === "warning"
          ? ExclamationTriangleIcon
          : InformationCircleIcon;

  return (
    <RadixToast.Root
      className="toast"
      data-type={type}
      duration={type === "error" ? 7000 : 5000}
      onOpenChange={onOpenChange}
    >
      <Icon aria-hidden className="toast-icon" />
      <RadixToast.Description className="toast-message">
        {message}
      </RadixToast.Description>
      <RadixToast.Close className="toast-close" aria-label={close}>
        <XMarkIcon aria-hidden className="size-4" />
      </RadixToast.Close>
    </RadixToast.Root>
  );
}

export default Toast;

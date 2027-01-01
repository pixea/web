import { orderGallery } from "@/lib/loading";
import { useEffect, useEffectEvent, useState, useTransition } from "react";
import { useRouter } from "@/i18n/navigation";
import type { Details } from "@/shop/model";
import type { CheckoutProps } from "./checkout-form";

export function useCheckoutSubmission({
  place,
  recover,
  onPlaced,
  revision,
  bankRevision,
  terms,
  storageKey = "pixea.checkout",
}: CheckoutProps) {
  const router = useRouter();
  const [error, setError] = useState<
    "changed" | "invalid" | "missing" | "retry" | "offline"
  >();
  const [checking, setChecking] = useState(false);
  const [pending, start] = useTransition();
  function openReceipt(id: string) {
    try {
      sessionStorage.removeItem(storageKey);
    } catch {}
    if (onPlaced) return onPlaced();
    const gallery = orderGallery();
    router.replace({
      pathname: "/receipt/[id]",
      params: { id },
      ...(gallery && { query: { gallery } }),
    });
  }
  async function checkReceipt() {
    if (!recover) return setError("retry");
    setChecking(true);
    setError(undefined);
    try {
      const result = await recover(revision);
      if ("id" in result) return openReceipt(result.id);
      setError(result.error);
      if (result.error === "changed") router.refresh();
    } catch {
      setError("offline");
    } finally {
      setChecking(false);
    }
  }
  const reconnect = useEffectEvent(() => {
    if (!pending && error === "offline") start(checkReceipt);
  });
  useEffect(() => {
    const online = () => reconnect();
    window.addEventListener("online", online);
    return () => window.removeEventListener("online", online);
  }, []);
  function submitOrder(
    details: Details,
    invalid: (reason: "recipient" | "invalid") => void,
  ) {
    if (!place) return;
    setError(undefined);
    start(async () => {
      try {
        const result = await place(details, revision, bankRevision, terms);
        if (result.id) return openReceipt(result.id);
        const reason = result.error ?? "retry";
        if (reason === "retry") return checkReceipt();
        if (reason === "recipient") {
          return invalid(reason);
        }
        setError(reason);
        if (reason === "invalid") {
          invalid(reason);
        }
        if (reason === "changed") router.refresh();
      } catch {
        return checkReceipt();
      }
    });
  }
  return {
    error,
    checking,
    pending,
    clearError: () => setError(undefined),
    retry: () => start(checkReceipt),
    submitOrder,
  };
}

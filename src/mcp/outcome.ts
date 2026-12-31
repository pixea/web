// Normalize the shop's existing result types at the adapter boundary. Preserve
// successful payloads for existing clients. Never forward provider exceptions.
export type Failure = { error: string; message: string };
export type Outcome =
  | { state: "completed" | "queued" | "preview"; result: unknown }
  | { state: "rejected" | "failed" | "needs_verification"; result: Failure };

export function rejected(code: unknown): Outcome {
  const changed = code === "changed" || code === "stale";
  const error =
    typeof code === "string" &&
    [
      "changed",
      "stale",
      "invalid",
      "busy",
      "missing",
      "forbidden",
      "closed",
      "unavailable",
      "unconfirmed",
      "retry",
    ].includes(code)
      ? code
      : "rejected";
  return {
    state: "rejected",
    result: {
      error,
      message: changed
        ? "The record changed. Refresh it and request a new review."
        : "The operation was not applied. Check the current record, permissions and inputs.",
    },
  };
}

export const uncertain = (): Outcome => ({
  state: "needs_verification",
  result: {
    error: "unconfirmed",
    message:
      "Check the record in Pixea before doing anything else. Do not repeat this operation.",
  },
});

export function outcome(value: unknown): Outcome {
  if (value == null || value === false) return rejected("unavailable");
  if (typeof value === "string") {
    if (value === "pending") return { state: "queued", result: value };
    if (value === "preview") return { state: "preview", result: value };
    if (value === "review" || value === "retry") return uncertain();
    if (!["sent", "saved", "ready", "discarded"].includes(value))
      return rejected(value);
  }
  if (typeof value === "object") {
    // The editor can save a draft before all required options are chosen.
    // Its error field describes the quote, not the outcome of that edit.
    const draft =
      "cartId" in value &&
      "saved" in value &&
      "item" in value &&
      "each" in value;
    if ("error" in value && value.error != null && !draft)
      return value.error === "retry" ? uncertain() : rejected(value.error);
    if ("result" in value && value.result === "error")
      return rejected("message" in value ? value.message : null);
    if (
      ("ok" in value && value.ok === false) ||
      ("sent" in value && value.sent === false)
    )
      return rejected("rejected");
  }
  return { state: "completed", result: value };
}

export function toolError(message: string, error = "unavailable") {
  return {
    isError: true,
    structuredContent: { error, message },
    content: [{ type: "text", text: message }],
  };
}

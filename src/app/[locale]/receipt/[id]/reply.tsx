"use client";

import { FieldLabel } from "@/components/field-label";
import { useActionState } from "react";
import { reply } from "./reply-action";
import { useToastAfter } from "@/components/toast/toast";

export default function Reply({
  id,
  nonce,
  sk,
}: {
  id: string;
  nonce: string;
  sk: boolean;
}) {
  const [state, send, pending] = useActionState(reply.bind(null, id), {
    nonce,
  });
  useToastAfter(pending, () => {
    if (state.sent === true)
      return {
        type: "success",
        message: sk ? "Správa odoslaná." : "Message sent.",
      };
    if (state.sent === false)
      return {
        type: "error",
        message: sk
          ? "Správu sa nepodarilo odoslať. Skúste to znova."
          : "Couldn’t send your message. Please try again.",
      };
    return null;
  });
  return (
    <form action={send} className="grid gap-3">
      <label className="grid gap-2 font-semibold">
        <FieldLabel required>
          {sk ? "Správa pre Pixea" : "Message Pixea"}
        </FieldLabel>
        <textarea
          key={state.nonce}
          name="message"
          rows={3}
          className="input font-normal"
          required
          maxLength={2000}
          defaultValue={state.draft}
        />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className="btn btn-main" disabled={pending}>
          {sk ? "Odoslať správu" : "Send message"}
        </button>
      </div>
    </form>
  );
}

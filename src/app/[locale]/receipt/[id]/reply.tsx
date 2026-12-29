"use client";

import { FieldLabel } from "@/components/field-label";
import { useActionState } from "react";
import { reply } from "./reply-action";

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
        {!pending && state.sent === true && (
          <p role="status">{sk ? "Správa odoslaná." : "Message sent."}</p>
        )}
        {!pending && state.sent === false && (
          <p role="alert">
            {sk
              ? "Správu sa nepodarilo odoslať. Skúste to znova."
              : "Couldn’t send your message. Please try again."}
          </p>
        )}
      </div>
    </form>
  );
}

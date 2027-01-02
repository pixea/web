"use client";
import { Action } from "@/components/workspace-ui";
import { FieldLabel } from "@/components/field-label";
import { useState, useTransition } from "react";
import { TextArea } from "@radix-ui/themes";
import { review } from "@/shop/transfer-actions";
import { useToastAfter } from "@/components/toast/toast";

export default function ReviewForm({
  id,
  version,
  sk,
}: {
  id: string;
  version: number;
  sk: boolean;
}) {
  const [pending, start] = useTransition();
  const [text, setText] = useState("");
  const [closing, setClosing] = useState(false);
  const [failed, setFailed] = useState(false);
  useToastAfter(pending, () =>
    failed
      ? {
          type: "error",
          message: sk
            ? "Zmenu sa nepodarilo uložiť. Skontrolujte poslednú poznámku."
            : "Changes could not be saved. Check the latest note.",
        }
      : null,
  );
  return (
    <form
      className="card mt-5 peer-open:hidden"
      onSubmit={(event) => {
        event.preventDefault();
        const close = closing;
        start(async () => {
          const ok = await review(
            id,
            version,
            close ? "close" : "note",
            text,
          ).catch(() => false);
          setFailed(!ok);
          if (ok) setText("");
        });
      }}
    >
      <label className="grid gap-2 font-medium">
        <FieldLabel required>
          {closing
            ? sk
              ? "Dôvod uzavretia"
              : "Reason for closing"
            : sk
              ? "Interná poznámka"
              : "Internal note"}
        </FieldLabel>
        <TextArea
          required
          maxLength={500}
          rows={3}
          size="3"
          value={text}
          onChange={(e) => setText(e.target.value)}
          disabled={pending}
        />
      </label>
      {closing && (
        <p className="text-sm text-gray-11">
          {sk
            ? "Prevod zmizne zo zoznamu Problémy. Stav úhrady sa nezmení."
            : "This transfer will leave Problems. The payment status stays unchanged."}
        </p>
      )}
      <div className="flex flex-row-reverse flex-wrap items-center gap-3">
        <Action
          kind="main"
          type="submit"
          loading={pending}
          disabled={!text.trim()}
        >
          {closing
            ? sk
              ? "Potvrdiť uzavretie"
              : "Confirm closure"
            : sk
              ? "Uložiť poznámku"
              : "Save note"}
        </Action>
        <Action
          type="button"
          disabled={pending}
          onClick={() => {
            setClosing(!closing);
            setFailed(false);
          }}
        >
          {closing
            ? sk
              ? "Späť"
              : "Back"
            : sk
              ? "Uzavrieť kontrolu"
              : "Close review"}
        </Action>
      </div>
    </form>
  );
}

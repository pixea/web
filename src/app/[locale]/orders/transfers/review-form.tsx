"use client";
import { FieldLabel } from "@/components/field-label";
import { useState, useTransition } from "react";
import { Button, TextArea } from "@radix-ui/themes";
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
      className="mt-5 grid gap-3 peer-open:hidden"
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
            ? "Prevod zmizne zo zoznamu Na riešenie. Stav úhrady sa nezmení."
            : "This transfer will leave Needs attention. The payment status stays unchanged."}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <Button
          size="3"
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
        </Button>
        <button
          type="button"
          className="min-h-11 cursor-pointer text-sm font-medium text-blue-11 hover:underline"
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
        </button>
      </div>
    </form>
  );
}

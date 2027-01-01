"use client";

import { useLocale } from "next-intl";
import { useState, useTransition } from "react";
import type { Note, Subject } from "@/shop/staff-note";
import { saveNote } from "@/shop/staff-note-actions";
import { useToast } from "./toast/toast";
import { Action, Card } from "./workspace-ui";

/** A note only the team can see, on an order or a customer. */
export default function StaffNote({
  subject,
  note,
}: {
  subject: Subject;
  note?: Note;
}) {
  const sk = useLocale() === "sk";
  const { show } = useToast();
  const [saved, setSaved] = useState(note);
  const [body, setBody] = useState(note?.body ?? "");
  const [pending, start] = useTransition();
  const changed = body.trim() !== (saved?.body ?? "");
  return (
    <Card tone="note" title={sk ? "Poznámka pre tím" : "Team note"}>
      <form
        className="grid gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          start(async () => {
            const changedAt = await saveNote(
              subject,
              body,
              saved?.changedAt ?? 0,
            ).catch(() => undefined);
            if (!changedAt)
              return show({
                type: "error",
                message: sk
                  ? "Poznámku medzitým niekto zmenil alebo vypadlo spojenie. Skopírujte si text a obnovte stránku."
                  : "Somebody has changed the note, or the connection dropped. Copy your text and reload.",
              });
            setSaved({ body: body.trim(), changedAt });
            show({ type: "success", message: sk ? "Uložené" : "Saved" });
          });
        }}
      >
        <textarea
          aria-label={sk ? "Poznámka pre tím" : "Team note"}
          className="input h-auto py-2"
          rows={3}
          maxLength={4000}
          value={body}
          onChange={({ target }) => setBody(target.value)}
          placeholder={
            sk ? "Zákazník ju neuvidí." : "The customer won’t see it."
          }
        />
        {changed && (
          <div className="flex justify-end">
            <Action kind="main" type="submit" loading={pending}>
              {sk ? "Uložiť" : "Save"}
            </Action>
          </div>
        )}
      </form>
    </Card>
  );
}

"use client";

import { Action } from "@/components/workspace-ui";
import { TextArea } from "@radix-ui/themes";
import { useState, useSyncExternalStore, useTransition } from "react";
import { FieldLabel } from "@/components/field-label";
import { useToast } from "@/components/toast/toast";
import type { Locales } from "@/i18n/locales";
import { update } from "@/shop/production";
import type { Status } from "@/shop/sequence";
import type { Preferences } from "@/shop/settings/preferences";
import ReadyAnswers from "./ready-answers";

const key = (id: string) => "pixea.draft." + id;
const changed = "pixea-draft";

function read(id: string) {
  try {
    return localStorage.getItem(key(id)) ?? "";
  } catch {
    return "";
  }
}

function write(id: string, value: string) {
  try {
    if (value.trim()) localStorage.setItem(key(id), value);
    else localStorage.removeItem(key(id));
  } catch {
    // The text still stays in the form.
  }
  window.dispatchEvent(new Event(changed));
}

function subscribe(update: () => void) {
  window.addEventListener(changed, update);
  window.addEventListener("storage", update);
  return () => {
    window.removeEventListener(changed, update);
    window.removeEventListener("storage", update);
  };
}

const useDraft = (id: string) =>
  useSyncExternalStore(
    subscribe,
    () => read(id),
    () => "",
  );

/** Marks a conversation with an unfinished reply on this device. */
export function DraftBadge({ id, locale }: { id: string; locale: Locales }) {
  if (!useDraft(id)) return null;
  return (
    <span className="shrink-0 text-sm font-medium text-[var(--danger)]">
      {locale === "sk" ? "Rozpísané" : "Draft"}
    </span>
  );
}

/** Writes to the customer of an order. Unfinished text waits on this device. */
export default function MessageForm({
  id,
  revision,
  status,
  latest,
  email,
  sends,
  answers,
  language,
  locale,
}: {
  id: string;
  revision: number;
  status: Status;
  latest: string | null;
  email: string;
  sends: boolean;
  answers: Preferences["replies"];
  language: Locales;
  locale: Locales;
}) {
  const sk = locale === "sk";
  const { show } = useToast();
  const saved = useDraft(id);
  const [typed, setTyped] = useState<string>();
  const [pending, start] = useTransition();
  const text = typed ?? saved;
  return (
    <form
      className="grid gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData();
        form.set("status", status);
        form.set("note", text);
        start(async () => {
          const ok = await update(id, revision, latest, form).catch(
            () => false,
          );
          if (ok) {
            setTyped("");
            write(id, "");
          }
          show(
            ok
              ? {
                  type: "success",
                  message: sends
                    ? sk
                      ? "Správa je uložená a odosiela sa."
                      : "Message saved and on its way."
                    : sk
                      ? "Správa je uložená. Testovací web e-maily neposiela."
                      : "Message saved. This test site doesn’t send emails.",
                }
              : {
                  type: "error",
                  message: sk
                    ? "Správa sa neodoslala, objednávka sa medzitým zmenila. Skúste to znova."
                    : "Not sent, the order has changed since. Try again.",
                },
          );
        });
      }}
    >
      <ReadyAnswers
        answers={answers}
        language={language}
        text={text}
        onText={(next) => {
          setTyped(next);
          write(id, next);
        }}
        sk={sk}
      />
      <label className="grid gap-1.5 text-sm font-medium">
        <FieldLabel required>
          {sk ? "Správa pre zákazníka" : "Message to customer"}
        </FieldLabel>
        <TextArea
          size="3"
          rows={4}
          name="message"
          required
          maxLength={2000}
          value={text}
          onChange={(event) => {
            setTyped(event.target.value);
            write(id, event.target.value);
          }}
        />
      </label>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="min-w-0 text-sm text-[var(--muted)] [overflow-wrap:anywhere]">
          {sk ? "Komu" : "To"}: {email}
        </p>
        <Action
          kind="main"
          type="submit"
          className="ml-auto"
          loading={pending}
          disabled={!text.trim()}
        >
          {sk ? "Odoslať správu" : "Send message"}
        </Action>
      </div>
    </form>
  );
}

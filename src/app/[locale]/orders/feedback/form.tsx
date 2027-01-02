"use client";

import { Dialog } from "@radix-ui/themes";
import { CheckIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { useLocale, useTranslations } from "next-intl";
import { useActionState, useState, useTransition } from "react";
import { useToast } from "@/components/toast/toast";
import { Action } from "@/components/workspace-ui";
import { Link, useRouter } from "@/i18n/navigation";
import { anonymous } from "@/shop/feedback";
import type { Label, Topic } from "@/shop/feedback-insights";
import { labelFeedback, review } from "@/shop/moderation";
import { moodNames, topicNames } from "./labels";

/** Decide about one response. Criticism asks for a reply first, praise for
 *  publishing, and both can do either. */
export default function Form({
  id,
  revision,
  response,
  percent,
  reply,
}: {
  id: string;
  revision: number;
  response: string;
  percent: number;
  reply: "main" | "plain" | null;
}) {
  const [error, action, pending] = useActionState(
    review.bind(null, id, revision),
    null,
  );
  const sk = useLocale() === "sk";
  const t = useTranslations("Feedback");
  const [excerpt, setExcerpt] = useState(response.slice(0, 300));
  const text = excerpt.trim();
  const from = text ? response.indexOf(text) : -1;
  const checks = [
    [from >= 0, sk ? "Doslovne z odpovede" : "Word for word from the response"],
    [
      !!text && text.length <= 300,
      sk ? `${text.length} z 300 znakov` : `${text.length} of 300 characters`,
    ],
    [
      anonymous(text.slice(0, 300) || "–"),
      sk ? "Bez kontaktov a odkazov" : "No contacts or links",
    ],
  ] as const;
  return (
    <form action={action} className="grid gap-4">
      <blockquote
        className="whitespace-pre-line text-lg leading-relaxed [overflow-wrap:anywhere]"
        onPointerUp={(event) => {
          // Marking a part of the response is the quickest way to quote it.
          const marked = window.getSelection();
          const part = marked?.toString().trim();
          if (
            part &&
            part.length > 2 &&
            event.currentTarget.contains(marked!.anchorNode) &&
            event.currentTarget.contains(marked!.focusNode) &&
            response.includes(part)
          )
            setExcerpt(part);
        }}
      >
        {from < 0 ? (
          response
        ) : (
          <>
            {response.slice(0, from)}
            <mark className="rounded bg-[var(--tint)] py-0.5 text-[var(--ink)]">
              {text}
            </mark>
            {response.slice(from + text.length)}
          </>
        )}
      </blockquote>
      <div className="grid gap-4 md:grid-cols-2">
        <label className="grid content-start gap-1.5">
          <span className="font-semibold">{t("excerpt")}</span>
          <textarea
            name="excerpt"
            value={excerpt}
            onChange={({ target }) => setExcerpt(target.value)}
            rows={4}
            className="input h-auto py-2"
          />
          <span className="text-sm text-[var(--muted)]">
            {sk
              ? "Najrýchlejšie ho vyberiete označením textu v odpovedi."
              : "The quickest way is to mark it in the response above."}
          </span>
        </label>
        <div className="grid content-start gap-2 rounded-xl bg-[var(--surface)] p-4">
          <p className="font-semibold">
            {sk ? "Takto to uvidia na webe" : "How the website will show it"}
          </p>
          <p className="[overflow-wrap:anywhere]">
            {sk ? "„" : "“"}
            {text}
            {sk ? "“" : "”"}
          </p>
          <p className="text-sm text-[var(--muted)]">
            {percent ? t("disclosure", { percent }) : t("purchase")}
          </p>
          <ul className="mt-1 grid gap-1 text-sm">
            {checks.map(([ok, label]) => (
              <li key={label} className="flex items-center gap-2">
                {ok ? (
                  <CheckIcon
                    aria-hidden
                    className="size-4 stroke-2 text-[var(--ok)]"
                  />
                ) : (
                  <XMarkIcon
                    aria-hidden
                    className="size-4 stroke-2 text-[var(--danger)]"
                  />
                )}
                <span className={ok ? "" : "text-[var(--danger)]"}>
                  {label}
                </span>
              </li>
            ))}
          </ul>
          <p className="text-sm">
            {sk
              ? "Skontrolujte sami, že v ňom nie sú mená a zmysel ostal rovnaký."
              : "Check yourself that there are no names and the meaning is the same."}
          </p>
        </div>
      </div>
      {error && (
        <p role="alert" className="font-medium text-[var(--danger)]">
          {t(error)}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-3">
        <Action disabled={pending} type="submit" name="action" value="hide">
          {t("skip")}
        </Action>
        {reply === "plain" && <ReplyLink id={id} sk={sk} />}
        <Action
          kind={reply === "main" ? "plain" : "main"}
          disabled={pending}
          type="submit"
          name="action"
          value="publish"
        >
          {t("publish")}
        </Action>
        {reply === "main" && <ReplyLink id={id} sk={sk} main />}
      </div>
    </form>
  );
}

export function ReplyLink({
  id,
  sk,
  main,
}: {
  id: string;
  sk: boolean;
  main?: boolean;
}) {
  return (
    <Action asChild kind={main ? "main" : "plain"}>
      <Link
        prefetch={false}
        href={{
          pathname: "/orders/[id]",
          params: { id },
          hash: "conversation",
        }}
      >
        {sk ? "Odpovedať" : "Reply"}
      </Link>
    </Action>
  );
}

/** Takes a quote off the website. */
export function Hide({ id, revision }: { id: string; revision: number }) {
  const t = useTranslations("Feedback");
  const [error, action, pending] = useActionState(
    review.bind(null, id, revision),
    null,
  );
  return (
    <form action={action} className="flex items-center gap-3">
      {error && (
        <p role="alert" className="font-medium text-[var(--danger)]">
          {t(error)}
        </p>
      )}
      <Action disabled={pending} type="submit" name="action" value="hide">
        {t("hide")}
      </Action>
    </form>
  );
}

/** Corrects what Pixea guessed the response is about. */
export function EditLabels({
  id,
  labels,
  checked,
}: {
  id: string;
  labels: Label[];
  checked: boolean;
}) {
  const sk = useLocale() === "sk";
  const names = topicNames(sk);
  const moods = moodNames(sk);
  const router = useRouter();
  const { show } = useToast();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger>
        <button
          type="button"
          className="text-link inline-flex min-h-9 items-center text-sm"
        >
          {checked
            ? sk
              ? "Upraviť témy"
              : "Edit topics"
            : sk
              ? "Skontrolovať témy"
              : "Check topics"}
        </button>
      </Dialog.Trigger>
      <Dialog.Content maxWidth="480px">
        <Dialog.Title>
          {sk ? "O čom odpoveď je" : "What it is about"}
        </Dialog.Title>
        <Dialog.Description size="3" color="gray">
          {sk
            ? "Podľa toho sa počíta prehľad hodnotení."
            : "The overview is counted from this."}
        </Dialog.Description>
        <form
          className="mt-4"
          onSubmit={(event) => {
            event.preventDefault();
            const next = [...new FormData(event.currentTarget)].flatMap(
              ([topic, mood]) =>
                mood
                  ? [{ topic: topic as Topic, mood: mood as Label["mood"] }]
                  : [],
            );
            start(async () => {
              if (await labelFeedback(id, next).catch(() => false)) {
                setOpen(false);
                return router.refresh();
              }
              show({
                type: "error",
                message: sk
                  ? "Uloženie sa nepodarilo. Skúste to znova."
                  : "Saving failed. Try again.",
              });
            });
          }}
        >
          <ul className="divide-y divide-[var(--line)]">
            {(Object.keys(names) as Topic[]).map((topic) => (
              <li key={topic}>
                <label className="flex items-center justify-between gap-4 py-2 font-medium">
                  {names[topic]}
                  <select
                    name={topic}
                    className="input !w-40 font-normal"
                    defaultValue={
                      labels.find((label) => label.topic === topic)?.mood ?? ""
                    }
                  >
                    <option value="">
                      {sk ? "Nespomína" : "Not mentioned"}
                    </option>
                    <option value="praise">{moods.praise}</option>
                    <option value="criticism">{moods.criticism}</option>
                  </select>
                </label>
              </li>
            ))}
          </ul>
          <div className="mt-4 flex justify-end gap-3">
            <Dialog.Close>
              <Action type="button">{sk ? "Zrušiť" : "Cancel"}</Action>
            </Dialog.Close>
            <Action type="submit" kind="main" loading={pending}>
              {sk ? "Uložiť" : "Save"}
            </Action>
          </div>
        </form>
      </Dialog.Content>
    </Dialog.Root>
  );
}

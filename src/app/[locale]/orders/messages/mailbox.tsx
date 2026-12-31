"use client";
import { FieldLabel } from "@/components/field-label";
import { useEffect, useState, useTransition, type ReactNode } from "react";
import { Button, TextField, TextArea } from "@radix-ui/themes";
import {
  PaperAirplaneIcon,
  PencilSquareIcon,
} from "@heroicons/react/24/outline";
import { Link } from "@/i18n/navigation";
import type { Locales } from "@/i18n/locales";
import { copy } from "@/shop/copy";
import type { Match } from "@/shop/order-lookup";
import OrderSearch, { SearchBox, type Recipient } from "../search";
import { history, send } from "@/shop/messages";
import { useToast } from "@/components/toast/toast";

type Reply = { id: string; email: string; subject: string };
type Props = {
  reply?: Reply;
  write?: boolean;
  tabbed?: boolean;
  locale: Locales;
  query: string;
  items: Awaited<ReturnType<typeof history>>;
  matches: Match[];
  preview: boolean;
  children: ReactNode;
};

export default function Mailbox({
  locale,
  query,
  items,
  matches,
  children,
  preview,
  reply,
  write,
  tabbed,
}: Props) {
  const sk = locale === "sk";
  const { show } = useToast();
  const [target, setTarget] = useState<Recipient>();
  const [compose, setCompose] = useState(!!write);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [nonce, setNonce] = useState(() => (write ? crypto.randomUUID() : ""));
  const [review, setReview] = useState(false);
  const [status, setStatus] = useState<Awaited<ReturnType<typeof send>>>();
  const [busy, start] = useTransition();
  const [list, setList] = useState({ query, page: 0, items });
  const visible = list.page === 0 && list.query === query ? items : list.items;
  const accepted =
    status === "sent" ||
    (status === "pending" &&
      visible.some(
        (item) => item.id === (target?.order ? "note-" : "direct-") + nonce,
      ));
  useEffect(() => {
    if (!accepted) return;
    show({
      type: "success",
      message: sk ? "E-mail odoslaný." : "Email sent.",
    });
  }, [accepted, show, sk]);
  const date = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Bratislava",
  });

  function find(value: string, page = 0) {
    setStatus(undefined);
    start(async () =>
      setList({ query: value, page, items: await history(value, page) }),
    );
  }
  function create(selected?: Recipient) {
    setTarget(selected);
    setSubject(reply?.subject ?? "");
    setBody("");
    setNonce(crypto.randomUUID());
    setReview(false);
    setStatus(undefined);
    setCompose(true);
  }
  function submit() {
    if (!target || preview) return;
    start(async () => {
      const result = await send({
        nonce,
        replyId: reply?.id,
        subject,
        body,
        email: target.email,
        locale: target.locale,
        orderId: target.order?.id ?? null,
      });
      setStatus(result);
      if (result === "sent" || result === "pending") {
        setCompose(false);
        if (reply) return;
        const value = target.order
          ? "#" + target.order.reference
          : result === "pending"
            ? query
            : target.email;
        setList({ query: value, page: 0, items: await history(value, 0) });
      } else setReview(false);
    });
  }
  const selected = query && query === list.query ? matches[0] : undefined;
  const title = reply
    ? sk
      ? "Odpoveď"
      : "Reply"
    : sk
      ? "Nová správa"
      : "New message";
  if (reply && !compose)
    return (
      <div className="flex flex-wrap items-center gap-3 border-t border-gray-6 pt-4">
        <Button size="3" onClick={() => create({ email: reply.email, locale })}>
          {sk ? "Odpovedať" : "Reply"}
        </Button>
        {children}
      </div>
    );
  const email = sk ? "Príjemca" : "Recipient";
  const language = sk ? "Jazyk" : "Language";
  if (compose)
    return (
      <section className="mt-4">
        <div className="flex items-center justify-between border-b border-gray-6 pb-3">
          <h2 className="text-lg font-semibold">{title}</h2>
          <Button
            variant="ghost"
            onClick={() => setCompose(false)}
            disabled={busy}
          >
            {sk ? "Zrušiť" : "Cancel"}
          </Button>
        </div>
        {!target ? (
          <OrderSearch locale={locale} recent={matches} pick={setTarget} />
        ) : (
          <form
            className="mt-4 grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (!review) setReview(true);
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <span className="text-sm text-gray-11">
                  {email}
                  {target.order ? " · #" + target.order.reference : ""}
                </span>
                <p className="font-semibold [overflow-wrap:anywhere]">
                  {target.email}
                </p>
              </div>
              {!review && !reply && (
                <Button
                  variant="ghost"
                  type="button"
                  onClick={() => setTarget(undefined)}
                >
                  {sk ? "Zmeniť" : "Change"}
                </Button>
              )}
            </div>
            {review ? (
              <div className="space-y-3 rounded-4 border border-gray-6 p-4 [overflow-wrap:anywhere]">
                <div className="text-sm font-medium text-gray-11">
                  Pixea · {target.locale === "sk" ? "Slovenčina" : "English"}
                </div>
                <h3 className="text-lg font-semibold">{subject}</h3>
                <p className="whitespace-pre-line">{body}</p>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-end gap-3">
                  <label className="grid min-w-[12rem] flex-1 gap-1.5 text-sm font-medium">
                    <FieldLabel required>
                      {sk ? "Predmet" : "Subject"}
                    </FieldLabel>
                    <TextField.Root
                      size="3"
                      value={subject}
                      readOnly={!!reply}
                      onChange={(e) => setSubject(e.target.value)}
                      required
                      maxLength={140}
                    />
                  </label>
                  <label className="grid gap-1.5 text-sm font-medium">
                    <FieldLabel required>{language}</FieldLabel>
                    <select
                      className="h-11 rounded-3 border border-gray-7 bg-panel-solid px-2 text-base"
                      value={target.locale}
                      onChange={(e) =>
                        setTarget({
                          ...target,
                          locale: e.target.value as Locales,
                        })
                      }
                    >
                      <option value="sk">Slovenčina</option>
                      <option value="en">English</option>
                    </select>
                  </label>
                </div>
                <label className="grid gap-1.5 text-sm font-medium">
                  <FieldLabel required>{sk ? "Správa" : "Message"}</FieldLabel>
                  <TextArea
                    size="3"
                    rows={6}
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                    required
                    maxLength={2000}
                  />
                </label>
              </>
            )}
            {status === "invalid" && (
              <p role="alert">
                {sk
                  ? "Skontrolujte príjemcu a správu."
                  : "Check the recipient and message."}
              </p>
            )}
            {status === "private" && (
              <p role="alert">
                {sk
                  ? "Odstráňte prihlasovacie odkazy a kódy."
                  : "Remove sign-in links and codes."}
              </p>
            )}
            <div className="flex flex-wrap items-center justify-end gap-4">
              {review ? (
                <>
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => setReview(false)}
                    disabled={busy}
                  >
                    {sk ? "Upraviť" : "Edit"}
                  </Button>
                  <Button
                    size="3"
                    type="button"
                    loading={busy}
                    disabled={preview}
                    onClick={submit}
                  >
                    <PaperAirplaneIcon className="size-4" />
                    {sk ? "Odoslať e-mail" : "Send email"}
                  </Button>
                </>
              ) : (
                <Button
                  size="3"
                  type="submit"
                  disabled={!subject.trim() || !body.trim()}
                >
                  {sk ? "Skontrolovať" : "Review email"}
                </Button>
              )}
            </div>
            {review && preview && (
              <p className="text-sm text-gray-11">
                {sk
                  ? "V náhľade sa e-maily neodosielajú."
                  : "Email is disabled in this preview."}
              </p>
            )}
          </form>
        )}
      </section>
    );
  return (
    <section className="mt-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className={tabbed ? "sr-only" : "text-lg font-semibold"}>
          {sk ? "Odoslané" : "Sent"}
        </h2>
        <Button
          size="3"
          className="ml-auto"
          onClick={() =>
            create(
              selected
                ? {
                    email: selected.email,
                    locale: selected.locale,
                    order: selected.cancelledAt ? undefined : selected,
                  }
                : undefined,
            )
          }
        >
          <PencilSquareIcon className="size-5" />
          {title}
        </Button>
      </div>
      {status === "pending" && !accepted && (
        <p role="status" className="mt-3">
          {sk
            ? "Správa je uložená a čaká na odoslanie."
            : "Message saved and awaiting delivery."}
          {target?.order && (
            <>
              {" "}
              <Link
                prefetch={false}
                href={{
                  pathname: "/orders/[id]",
                  params: { id: target.order.id },
                  hash: "messages",
                }}
                className="text-blue-11 underline"
              >
                #{target.order.reference}
              </Link>
            </>
          )}
        </p>
      )}
      {children}
      <div className="my-4">
        <SearchBox sk={sk} value={list.query} run={find} busy={busy} />
      </div>
      {!visible.length && (
        <p role="status" className="text-gray-11">
          {sk ? "Žiadne odoslané správy." : "No sent messages."}
        </p>
      )}
      <ol className="divide-y divide-gray-6">
        {visible.slice(0, 20).map((item) => (
          <li
            key={item.id}
            className="grid gap-2 py-4 [overflow-wrap:anywhere]"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <button
                type="button"
                className="text-left text-sm font-medium text-blue-11 hover:underline"
                onClick={() => create({ email: item.recipient, locale })}
              >
                {item.recipient}
              </button>
              <time className="text-xs text-gray-11" dateTime={item.sent}>
                {date.format(new Date(item.sent))}
              </time>
            </div>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="font-semibold">
                {item.subject ??
                  (item.cancelled
                    ? copy[locale].cancelled
                    : item.status
                      ? copy[locale].status[item.status]
                      : sk
                        ? "E-mail"
                        : "Email")}
              </h3>
              {item.threadId && (
                <Link
                  prefetch={false}
                  href={{
                    pathname: "/orders/messages",
                    query: { thread: item.threadId },
                  }}
                  className="text-sm text-blue-11 hover:underline"
                >
                  {sk ? "Konverzácia" : "Conversation"}
                </Link>
              )}
              {item.orderId && (
                <Link
                  href={{
                    pathname: "/orders/[id]",
                    params: { id: item.orderId },
                  }}
                  prefetch={false}
                  className="text-sm text-blue-11 hover:underline"
                >
                  #{item.reference}
                </Link>
              )}
            </div>
            {item.note ? (
              <p className="whitespace-pre-line text-sm">{item.note}</p>
            ) : (
              <p className="text-xs text-gray-11">
                {sk ? "Len záznam o odoslaní" : "Send record only"}
              </p>
            )}
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap justify-between gap-4 py-4">
        {list.page > 0 && (
          <Button
            variant="ghost"
            onClick={() => find(list.query, list.page - 1)}
          >
            {sk ? "Predchádzajúce" : "Previous"}
          </Button>
        )}
        {list.query && (
          <Button variant="ghost" onClick={() => find("")}>
            {sk ? "Zrušiť hľadanie" : "Clear search"}
          </Button>
        )}
        {visible.length > 20 && (
          <Button
            variant="ghost"
            onClick={() => find(list.query, list.page + 1)}
          >
            {sk ? "Ďalšie" : "Next"}
          </Button>
        )}
      </div>
    </section>
  );
}

export function Compose({
  locale,
  children,
  ...reply
}: Reply & { locale: Locales; children: ReactNode }) {
  return (
    <Mailbox
      key={reply.id}
      locale={locale}
      query=""
      matches={[]}
      items={[]}
      preview={false}
      reply={reply}
    >
      {children}
    </Mailbox>
  );
}

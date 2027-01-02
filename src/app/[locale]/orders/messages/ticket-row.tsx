import { Status } from "@/components/workspace-ui";
import type { Locales } from "@/i18n/locales";
import { Link } from "@/i18n/navigation";
import type { Ticket } from "@/shop/tickets";
import { DraftBadge } from "../message-form";

/** One conversation in a list, with its latest message. */
export function TicketRow({
  ticket,
  locale,
}: {
  ticket: Ticket;
  locale: Locales;
}) {
  const sk = locale === "sk";
  const { kind, id, contact, reference, subject, body, open, customer } =
    ticket;
  const title =
    kind === "order"
      ? (sk ? "Objednávka #" : "Order #") + (reference ?? "")
      : kind === "event"
        ? sk
          ? "Prijatý e-mail na kontrolu"
          : "Incoming email to check"
        : subject || (sk ? "Bez predmetu" : "No subject");
  const state = ticket.waiting
    ? sk
      ? "Čaká na odoslanie"
      : "Waiting to be sent"
    : open
      ? sk
        ? "Čaká na odpoveď"
        : "Needs an answer"
      : sk
        ? "Vybavené"
        : "Resolved";
  return (
    <li>
      <Link
        prefetch={false}
        href={{
          pathname: "/orders/messages",
          query:
            kind === "order"
              ? { ticket: id }
              : kind === "thread"
                ? { thread: id }
                : { [kind === "event" ? "check" : "mail"]: id },
        }}
        className="grid min-w-0 gap-0.5 rounded-lg py-3 hover:text-[var(--link)]"
      >
        <span className="flex min-w-0 items-baseline justify-between gap-3">
          <strong
            className={`flex min-w-0 items-center gap-2 ${open ? "font-semibold" : "font-medium"}`}
          >
            {!!open && (
              <span
                aria-hidden
                className="size-2.5 shrink-0 rounded-full bg-[var(--action)]"
              />
            )}
            <span className="min-w-0 truncate">{title}</span>
          </strong>
          <time
            dateTime={ticket.created}
            className="shrink-0 text-sm text-[var(--muted)]"
          >
            {new Intl.DateTimeFormat(locale, {
              dateStyle: "medium",
              timeStyle: "short",
              timeZone: "Europe/Bratislava",
            }).format(new Date(ticket.created))}
          </time>
        </span>
        {contact && (
          <span className="truncate text-sm text-[var(--muted)]">
            {contact}
          </span>
        )}
        <span className="flex min-w-0 items-center justify-between gap-3 text-[0.9375rem]">
          <span className="min-w-0 truncate">
            {body
              ? (customer ? "" : "Pixea: ") + body
              : sk
                ? "Obsah nájdete v službe Resend."
                : "Read it in Resend."}
          </span>
          <span className="flex shrink-0 gap-3 text-sm text-[var(--muted)]">
            {kind === "order" && <DraftBadge id={id} locale={locale} />}
            <Status tone={!ticket.waiting && open ? "info" : "quiet"}>
              {state}
            </Status>
          </span>
        </span>
      </Link>
    </li>
  );
}

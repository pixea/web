import { Button } from "@radix-ui/themes";
import { FieldLabel } from "@/components/field-label";
import type { Locales } from "@/i18n/locales";
import { sendsMail } from "@/shop/mail";
import { mailTitle } from "@/shop/mail-title";
import { undoMs } from "@/shop/sequence";
import type { Queued } from "@/shop/outbox";
import { resolve, verify } from "@/shop/production";
import CheckDelivery from "./check-delivery";
import Retry from "./retry";

/** Emails that have not left yet: what, to whom, and what they wait for. */
export default function PendingMail({
  id,
  items,
  locale,
}: {
  /** The order, or the single email, they belong to. */
  id: string;
  items: Queued[];
  locale: Locales;
}) {
  const sk = locale === "sk";
  const sends = sendsMail();
  const date = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Bratislava",
  });
  const at = (value: string | number | null) =>
    value && Number.isFinite(new Date(value).getTime())
      ? date.format(new Date(value))
      : "";
  function reason(mail: Queued) {
    if (!sends)
      return sk
        ? "Testovací web e-maily neposiela."
        : "This test site doesn’t send emails.";
    switch (mail.state) {
      case "sending":
        return sk ? "Práve sa odosiela." : "Sending now.";
      case "behind":
        return sk
          ? "Odíde hneď po predchádzajúcom e-maile."
          : "Leaves right after the previous email.";
      case "held": {
        const leaves = at(Date.parse(mail.created ?? "") + undoMs);
        return sk
          ? `Odíde ${leaves}. Dovtedy sa dá zmena stavu vrátiť.`
          : `Leaves ${leaves}. The status change can be undone until then.`;
      }
      case "failed":
        return sk
          ? `Posledný pokus zlyhal (${at(mail.tried)}).`
          : `The last attempt failed (${at(mail.tried)}).`;
      default:
        return sk
          ? "Odošle sa automaticky do niekoľkých minút."
          : "Will be sent automatically within a few minutes.";
    }
  }
  return (
    <div
      id={id.startsWith("direct-") ? id : "messages"}
      className="scroll-mt-24 space-y-3"
    >
      {process.env.PIXEA_ENVIRONMENT === "production" &&
        process.env.PIXEA_INBOUND_RESEND_KEY &&
        items.some((m) => m.state === "failed" || m.state === "check") && (
          <CheckDelivery verify={verify.bind(null, id)} />
        )}
      <div className="flex flex-wrap items-center gap-3">
        <p role="status" className="font-medium">
          {sk ? "Čakajúce e-maily" : "Pending emails"} · {items.length}
        </p>
        {sends &&
          items.some((m) => m.state === "failed" || m.state === "waiting") && (
            <Retry id={id} sk={sk} />
          )}
      </div>
      <ul className="grid gap-3">
        {items.map((mail) => {
          const heading = (
            <>
              <p className="font-semibold">{mailTitle(mail, locale)}</p>
              <p className="text-[var(--muted)]">
                {sk ? "Komu" : "To"}:{" "}
                {mail.recipient ?? (sk ? "predajňa" : "the shop")}
              </p>
            </>
          );
          if (mail.state !== "check" || !sends)
            return (
              <li key={mail.id} className="text-sm [overflow-wrap:anywhere]">
                {heading}
                <p className="text-[var(--muted)]">{reason(mail)}</p>
              </li>
            );
          const first = Number.isSafeInteger(mail.firstAttemptAt);
          const attempted = at(first ? mail.firstAttemptAt : mail.tried);
          const timing = first
            ? sk
              ? "Prvý pokus"
              : "First attempt"
            : sk
              ? "Posledný pokus"
              : "Last attempt";
          return (
            <li key={mail.id}>
              <form
                action={resolve.bind(null, id, {
                  id: mail.id,
                  staff: mail.staff,
                  tried: mail.tried,
                })}
                className="grid max-w-lg gap-3 rounded-4 border border-gray-6 p-4 text-sm [overflow-wrap:anywhere]"
              >
                <div>{heading}</div>
                <p className="font-semibold">
                  {sk ? "Overte odoslanie" : "Check delivery"}
                </p>
                <p>
                  {sk
                    ? "Nevieme, či e-mail odišiel. Pozrite sa do služby Resend. Znova ho pošlite, len ak odmietla všetky pokusy."
                    : "We can’t tell whether this email left. Check in Resend and retry only if it rejected every attempt."}
                </p>
                <div className="text-gray-11">
                  {attempted && (
                    <p>
                      {timing} · {attempted}
                    </p>
                  )}
                  <p>
                    {sk ? "ID správy" : "Message ID"} ·{" "}
                    <code className="select-all break-all text-xs">
                      {mail.id}
                    </code>
                  </p>
                </div>
                <label className="grid gap-2 font-medium">
                  <FieldLabel required>
                    {sk ? "Výsledok overenia" : "Provider result"}
                  </FieldLabel>
                  <select
                    className="w-full min-w-0 rounded-3 border border-gray-7 px-2 py-2 text-base font-normal bg-panel-solid"
                    name="provider"
                    required
                    defaultValue=""
                  >
                    <option value="">
                      {sk ? "Vyberte výsledok" : "Select a result"}
                    </option>
                    <option value="accepted">
                      {sk
                        ? "Prijaté · neposielať znova"
                        : "Accepted · skip resend"}
                    </option>
                    <option value="rejected">
                      {sk
                        ? "Odmietnuté · poslať znova"
                        : "Rejected · retry delivery"}
                    </option>
                  </select>
                </label>
                <Button
                  className="justify-self-start"
                  size="3"
                  variant="soft"
                  type="submit"
                >
                  {sk ? "Potvrdiť a pokračovať" : "Confirm and resume"}
                </Button>
              </form>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

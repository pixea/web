import type { Locales } from "@/i18n/locales";
import { copy } from "./copy";
import type { Queued } from "./outbox";

/** A name staff understand for an email, also before its subject is written. */
export function mailTitle(
  mail: Pick<Queued, "id" | "staff" | "status" | "revision" | "subject"> & {
    note?: string | null;
  },
  locale: Locales,
) {
  const sk = locale === "sk";
  const { id, staff, status, revision } = mail;
  if (id.startsWith("reply-"))
    return sk ? "Správa od zákazníka" : "Customer message";
  if (id.startsWith("correction-"))
    return staff
      ? sk
        ? "Zákazník odoslal úpravy"
        : "Customer submitted changes"
      : sk
        ? "Žiadosť o kontrolu objednávky"
        : "Request to check the order";
  if (staff) return sk ? "Nová objednávka" : "New order";
  if (id.startsWith("cancelled-")) return copy[locale].cancelled;
  if (id.startsWith("invoice-"))
    return mail.subject || (sk ? "Faktúra" : "Invoice");
  if (id.startsWith("note-") || id.startsWith("direct-") || !status)
    return mail.subject || (sk ? "Správa zákazníkovi" : "Message to customer");
  if (!revision) return sk ? "Potvrdenie objednávky" : "Order confirmation";
  if (mail.note && !id.startsWith("status-"))
    return sk ? "Správa zákazníkovi" : "Message to customer";
  return (
    (sk ? "Zmena stavu: " : "Status change: ") + copy[locale].status[status]
  );
}

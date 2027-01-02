import type { AttentionItem } from "./attention";
import { businessMinutes, type Calendar } from "./attention";

/** What happened, and what the link next to it says. */
export function attentionLabels(
  sk: boolean,
): Record<AttentionItem["reason"], [string, string]> {
  const mail = sk ? "Skontrolovať e-maily" : "Check emails";
  return {
    reply: [
      sk ? "Správa od zákazníka" : "Customer message",
      sk ? "Otvoriť správy" : "Open messages",
    ],
    inbound: [
      sk
        ? "Skontrolujte prijatý e-mail v Resend"
        : "Check incoming email in Resend",
      sk ? "Označiť ako vybavené" : "Mark resolved",
    ],
    bank: [
      sk ? "Nepriradená platba" : "Payment needs review",
      sk ? "Skontrolovať platbu" : "Review payment",
    ],
    invoice: [
      sk ? "Vystavenie faktúry zlyhalo" : "Invoice creation failed",
      sk ? "Otvoriť doklady" : "Open documents",
    ],
    verteco: [
      sk ? "Doručenie cez Verteco" : "Verteco delivery",
      sk ? "Overiť doručenie" : "Check delivery",
    ],
    taxReport: [
      sk ? "Hlásenie finančnej správe" : "Tax report",
      sk ? "Otvoriť hlásenie" : "Review report",
    ],
    customer: [
      sk ? "Čaká na zákazníka" : "Waiting for customer",
      sk ? "Zobraziť požiadavku" : "View request",
    ],
    review: [
      sk ? "Pripravené na kontrolu" : "Ready for staff review",
      sk ? "Porovnať úpravy" : "Compare edits",
    ],
    stage: [
      sk ? "Bez zmeny stavu" : "Past waiting limit",
      sk ? "Otvoriť objednávku" : "Open order",
    ],
    staffMail: [
      sk ? "Neodoslané upozornenie pre predajňu" : "Staff alert not sent",
      mail,
    ],
    customerMail: [
      sk ? "Neodoslaný e-mail zákazníkovi" : "Customer email not sent",
      mail,
    ],
  };
}

export function elapsed(now: number, since: string, calendar?: Calendar) {
  const minutes = businessMinutes(Date.parse(since), now, calendar);
  if (minutes < 1) return "< 1 min";
  if (minutes < 60) return minutes + " min";
  return Math.floor(minutes / 60) + " h";
}

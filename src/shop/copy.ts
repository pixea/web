import type { Locales } from "@/i18n/locales";

export const money = (cents: number, locale: Locales) =>
  new Intl.NumberFormat(locale, { style: "currency", currency: "EUR" }).format(
    cents / 100,
  );

export const percentage = (percent: number, locale: Locales) =>
  new Intl.NumberFormat(locale, { style: "percent" }).format(percent / 100);

export function deadline(timestamp: number, locale: Locales) {
  const timeZone = "Europe/Bratislava";
  const date = new Date(timestamp);
  const local = locale === "sk" ? "sk-SK" : "en-GB";
  const day = date.toLocaleDateString(local, {
    day: "numeric",
    month: "long",
    timeZone,
  });
  const hour = date.toLocaleTimeString(local, {
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
  });
  return day + (locale === "sk" ? " o\u00a0" : " at\u00a0") + hour;
}

export const copy = {
  en: {
    delivery: "Delivery",
    email: "Email",
    phone: "Phone",
    street: "Street and number",
    additional: "Apartment or floor",
    zip: "Postcode",
    city: "City",
    point: "Choose a pickup location",
    courier: "DPD home delivery",
    zbox: "Packeta pickup point or Z-BOX",
    payAtPickup: "Pay on pickup",
    personal: "Local pickup",
    payment: "Payment",
    transfer: "Bank transfer",
    collection: "Pay on delivery",
    confirm: "Review order",
    edit: "Edit details",
    place: "Order with obligation to pay",
    cancelled: "Order cancelled",
    cancelledText:
      "We’ve cancelled your order and won’t make it. You don’t need to pay anything. If you’ve already sent the payment, reply to this email and we’ll return it.",
    attached:
      "The terms you agreed to and the notice of your legal guarantee are attached.",
    total: "Total",
    due: "Due on delivery",
    received: "Payment received",
    pay: "Once you send the order, we’ll show you a QR code and the bank details.",
    next: "We’ll check your photos and order details, then email you the next steps.",
    invalid: "Check your email, phone number and delivery details.",
    missing:
      "An original photo is missing. Return to the item to upload it again.",
    changed: "Your order has changed. Check the updated items and total.",
    checking: "Checking your order…",
    checkAgain: "Check order status",
    offline: "We’ll check if your order went through when you’re back online.",
    retry: "We didn’t receive your order. You can safely place it again.",
    paused: "Ordering is unavailable. Your photos are still in the bag.",
    fix: "Check the items in your bag before ordering.",
    products: "Prints",
    order: "Order",
    reference: "Variable symbol",
    payee: "Beneficiary",
    instructions: "Copy the details or scan the QR code in your banking app.",
    saveCode: "Save QR code",
    status: {
      new: "Awaiting review",
      processed: "In production",
      prepared: "Ready for dispatch",
      delivery: "On the way",
      delivered: "Delivered",
    },
    progress: {
      new: "We’ll check your order and contact you by email.",
      processed: "We’re preparing your prints.",
      prepared: "We’ll let you know when your order leaves the shop.",
      delivery: "Your prints are on their way.",
      delivered: "How did your order turn out?",
    },
    view: "View my order",
    feedback: "Share feedback",
    thanks: "Thank you for your feedback.",
    signIn: "Sign in to leave feedback",
    sets: "sets",
    pieces: "prints",
    copies: "copies",
    help: "Questions about this order?",
    change: "Review changes",
    saved: "Use saved details",
    amount: "Amount",
    wrong: "Sign in with the email you used at checkout.",
  },
  sk: {
    delivery: "Doručenie",
    email: "E-mail",
    phone: "Telefón",
    street: "Ulica a číslo",
    additional: "Byt alebo poschodie",
    zip: "PSČ",
    city: "Mesto",
    point: "Vyberte miesto odberu",
    courier: "Kuriér na adresu DPD",
    zbox: "Odberné miesto Packeta alebo Z-BOX",
    payAtPickup: "Platba pri prevzatí",
    personal: "Osobný odber",
    payment: "Platba",
    transfer: "Bankový prevod",
    collection: "Dobierka",
    confirm: "Skontrolovať objednávku",
    edit: "Upraviť údaje",
    place: "Objednať s povinnosťou platby",
    cancelled: "Objednávka zrušená",
    cancelledText:
      "Vašu objednávku sme zrušili a nebudeme ju vyrábať. Nemusíte nič platiť. Ak ste už platbu odoslali, odpovedzte na tento e-mail a peniaze vám vrátime.",
    attached:
      "V prílohe nájdete podmienky, s ktorými ste súhlasili, a oznámenie o zákonnej záruke.",
    total: "Spolu",
    due: "Pri prevzatí zaplatíte",
    received: "Platba prijatá",
    pay: "Po odoslaní objednávky vám ukážeme QR kód a údaje na platbu.",
    next: "Skontrolujeme fotografie a údaje v objednávke. O ďalšom postupe vám napíšeme e-mail.",
    invalid: "Skontrolujte e-mail, telefón a údaje o doručení.",
    missing: "Chýba originál fotografie. Nahrajte ju znova v úprave položky.",
    changed: "Objednávka sa zmenila. Skontrolujte položky a novú cenu.",
    checking: "Overujeme objednávku…",
    checkAgain: "Overiť stav objednávky",
    offline:
      "Po obnovení spojenia automaticky overíme, či sme objednávku prijali.",
    retry: "Objednávku sme neprijali. Môžete ju bezpečne odoslať znova.",
    paused: "Objednávanie nie je dostupné. Fotografie zostali v košíku.",
    fix: "Pred objednaním skontrolujte položky v košíku.",
    products: "Tlač",
    order: "Objednávka",
    reference: "Variabilný symbol",
    payee: "Príjemca",
    instructions:
      "Skopírujte si údaje alebo načítajte QR kód v bankovej aplikácii.",
    saveCode: "Uložiť QR kód",
    status: {
      new: "Čaká na kontrolu",
      processed: "Vo výrobe",
      prepared: "Pripravená na odoslanie",
      delivery: "Na ceste",
      delivered: "Doručená",
    },
    progress: {
      new: "Objednávku skontrolujeme a ozveme sa vám e-mailom.",
      processed: "Pripravujeme vaše fotografie.",
      prepared: "Keď objednávku odošleme, dáme vám vedieť.",
      delivery: "Vaše fotografie sú na ceste.",
      delivered: "Ako ste boli s objednávkou spokojní?",
    },
    view: "Zobraziť objednávku",
    feedback: "Odoslať hodnotenie",
    thanks: "Ďakujeme za hodnotenie.",
    signIn: "Prihlásiť sa a ohodnotiť objednávku",
    sets: "súprav",
    pieces: "ks",
    copies: "ks",
    help: "Máte otázku k objednávke?",
    change: "Skontrolovať zmeny",
    saved: "Použiť uložené údaje",
    amount: "Suma",
    wrong: "Prihláste sa e-mailom použitým v objednávke.",
  },
};

/** Each section with one sentence about where a change shows up. */
export const texts = {
  sk: {
    shop: "Obchod",
    sales: "Predaj",
    work: "Práca",
    access: "Prístup",
    contact: [
      "Kontakt",
      "Zmení sa v pätičke, na stránke Kontakt, v e-mailoch a v obchodných podmienkach.",
    ],
    hours: [
      "Otváracie hodiny",
      "Podľa nich sa počíta čas na prehľade aj časové limity objednávok.",
    ],
    company: [
      "Fakturačné údaje",
      "Zmenia sa na nových faktúrach. Vystavené faktúry ostanú rovnaké.",
    ],
    delivery: [
      "Doručenie",
      "Zákazník s rozpracovanou objednávkou uvidí novú cenu pred odoslaním.",
    ],
    payments: [
      "Spôsoby platby",
      "Vypnutý spôsob sa v pokladni neponúka. Prijatých objednávok sa to netýka.",
    ],
    margin: ["Hranice marže", "Podľa nich sa farbia štítky s maržou."],
    limits: [
      "Časové limity",
      "Po uplynutí limitu sa objednávka objaví v Problémoch a označí sa, že mešká.",
    ],
    mails: [
      "Texty e-mailov",
      "Úvodný text e-mailu o stave objednávky. Prázdne pole použije pôvodný text.",
    ],
    replies: [
      "Pripravené odpovede",
      "Ponúknu sa pri písaní správy zákazníkovi. Pred odoslaním ich ešte upravíte.",
    ],
    alerts: [
      "Moje upozornenia",
      "Platia iba pre vás. Kolegovia si nastavia vlastné.",
    ],
    team: ["Tím", "Administrátor vidí všetko vrátane financií."],
    connections: ["Prepojenia", "Služby, ktoré Pixea používa."],
    history: ["História zmien", "Kto a kedy zmenil nastavenia."],
  },
  en: {
    shop: "Shop",
    sales: "Sales",
    work: "Work",
    access: "Access",
    contact: [
      "Contact",
      "Shown in the footer, on the Contact page, in emails and in the terms.",
    ],
    hours: [
      "Opening hours",
      "Used for the time on the dashboard and for order time limits.",
    ],
    company: [
      "Company details",
      "Used on new invoices. Issued invoices stay the same.",
    ],
    delivery: [
      "Delivery",
      "Customers in checkout see the new price before they order.",
    ],
    payments: [
      "Payment methods",
      "Checkout doesn’t offer a method that is off. Accepted orders don’t change.",
    ],
    margin: ["Margin limits", "They decide the colour of margin labels."],
    limits: [
      "Time limits",
      "Past its limit, an order shows up in Problems and is marked as late.",
    ],
    mails: [
      "Email texts",
      "The opening text of emails about an order’s status. An empty field keeps the usual text.",
    ],
    replies: [
      "Ready answers",
      "Offered when you write to a customer. You can edit them before sending.",
    ],
    alerts: ["My alerts", "Only for you. Colleagues set up their own."],
    team: ["Team", "An admin sees everything, including finances."],
    connections: ["Connections", "Services Pixea uses."],
    history: ["History of changes", "Who changed the settings and when."],
  },
} as const;

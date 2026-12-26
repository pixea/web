import type { Locales } from "@/i18n/locales";

// Copy that only the preview needs. Everything the shop shows too is in messages/*.json.
const en = {
  bar: "Nothing is saved, uploaded or ordered.",
  frame: { title: "Design preview", mockup: "Mockup", leave: "Back to shop", show: "Show" },
  other: "Without a picture",
  screens: {
    library: "Library",
    home: "Home",
    product: "Product",
    photos: "Photos and size",
    order: "Order",
  },
  from: "From",
  products: {
    prints: ["Photo prints", "For albums, frames and fridges."],
    canvas: ["Canvas", "Stretched on a frame, ready to hang."],
    panel: ["Panels", "Rigid, flat and modern."],
  },
  finish: {
    id: "finish",
    name: "Finish",
    choices: [
      { id: "glossy", name: "Glossy", description: "Deep colours with a shine." },
      { id: "matte", name: "Matte", description: "Soft, with no reflections." },
    ],
  },
  photos: {
    hint: "Try your own photos. They stay on this device.",
    sample: "Use sample photos",
    save: "Add to order",
    update: "Save changes",
  },
  order: {
    empty: "Your order is empty.",
    choose: "Choose photos",
    sample: "Fill with a sample order",
  },
  done: {
    title: "Thank you, this is where the order would be sent.",
    text: "This is a design preview, so nothing was ordered.",
    again: "Start again",
  },
  fields: { name: "Name and surname", email: "Email", invalid: "Check the email address." },
  library: {
    title: "Pixea design",
    lead: "Click through the whole order, or look at the parts it is made of. Prices, products and sizes are examples.",
    open: "Start the clickable preview",
    room: "The room",
    roomNote: "Pick a size and the view steps back to fit it. Everything stays to scale, and the wall picks up the colours of the photo.",
    swap: "Change photo",
    colors: "Colours and contrast",
    colorsNote: "All text reaches at least 7 : 1, the strictest web standard. The logo colours are an accent and never carry text.",
    type: "Text",
    typeNote: "Raleway for headings. Everything else uses the device’s own font, which people already read every day. Main text is 16 px.",
    headline: "Large headline",
    heading: "Section heading",
    body: "Main text people read. Comfortable for every age without shouting.",
    secondary: "Supporting text.",
    buttons: "Buttons",
    buttonsNote: "One main button per screen. Buttons are 44 px high, 48 px on touch screens.",
    main: "Main action",
    other: "Other action",
    disabled: "Unavailable",
    link: "Text link",
    form: "Form fields",
    parts: "Order parts",
  },
  pairs: ["Main button", "Text", "Text on panel", "Selected", "Supporting", "Supporting on panel", "Link", "Link on panel", "All good", "Error", "Error message", "Size switch"],
};

type Copy = typeof en;

const sk: Copy = {
  bar: "Nič sa neukladá, nenahráva ani neobjednáva.",
  frame: { title: "Ukážka dizajnu", mockup: "Mockup", leave: "Späť do obchodu", show: "Zobraziť" },
  other: "Bez obrázka",
  screens: {
    library: "Knižnica",
    home: "Úvod",
    product: "Produkt",
    photos: "Fotky a rozmer",
    order: "Objednávka",
  },
  from: "Od",
  products: {
    prints: ["Fotografie", "Do albumu, rámika aj na chladničku."],
    canvas: ["Obraz na plátne", "Napnutý na ráme, pripravený na zavesenie."],
    panel: ["Panely", "Pevné, rovné a moderné."],
  },
  finish: {
    id: "finish",
    name: "Povrch",
    choices: [
      { id: "glossy", name: "Lesklý", description: "Sýte farby s leskom." },
      { id: "matte", name: "Matný", description: "Jemný, bez odleskov." },
    ],
  },
  photos: {
    hint: "Vyskúšajte vlastné fotky. Zostanú v tomto zariadení.",
    sample: "Použiť ukážkové fotky",
    save: "Pridať do objednávky",
    update: "Uložiť zmeny",
  },
  order: {
    empty: "Vaša objednávka je prázdna.",
    choose: "Vybrať fotky",
    sample: "Vyplniť ukážkovú objednávku",
  },
  done: {
    title: "Ďakujeme, tu by sa objednávka odoslala.",
    text: "Toto je ukážka dizajnu, takže sa nič neobjednalo.",
    again: "Začať znova",
  },
  fields: { name: "Meno a priezvisko", email: "E-mail", invalid: "Skontrolujte e-mailovú adresu." },
  library: {
    title: "Dizajn Pixea",
    lead: "Preklikajte si celú objednávku alebo si pozrite časti, z ktorých sa skladá. Ceny, produkty a rozmery sú príklady.",
    open: "Spustiť klikateľnú ukážku",
    room: "Miestnosť",
    roomNote: "Vyberte rozmer a pohľad sa oddiali, aby sa zmestil. Všetko zostáva v mierke a stena preberá farby fotky.",
    swap: "Zmeniť fotku",
    colors: "Farby a kontrast",
    colorsNote: "Každý text má kontrast aspoň 7 : 1, čo je najprísnejší webový štandard. Farby loga sú len akcent, nikdy nie sú pod textom.",
    type: "Text",
    typeNote: "Raleway na nadpisy. Všetko ostatné používa písmo zariadenia, na ktoré sú ľudia zvyknutí. Hlavný text má 16 px.",
    headline: "Veľký nadpis",
    heading: "Nadpis sekcie",
    body: "Hlavný text na čítanie. Pohodlný pre každý vek a nie prehnane veľký.",
    secondary: "Doplnkový text.",
    buttons: "Tlačidlá",
    buttonsNote: "Jedno hlavné tlačidlo na obrazovku. Tlačidlá sú vysoké 44 px, na dotykových obrazovkách 48 px.",
    main: "Hlavná akcia",
    other: "Ďalšia akcia",
    disabled: "Nedostupné",
    link: "Textový odkaz",
    form: "Polia formulára",
    parts: "Časti objednávky",
  },
  pairs: ["Hlavné tlačidlo", "Text", "Text na paneli", "Vybrané", "Doplnkový text", "Doplnkový na paneli", "Odkaz", "Odkaz na paneli", "V poriadku", "Chyba", "Chybová správa", "Prepínač rozmeru"],
};

export const copy: Record<Locales, Copy> = { en, sk };

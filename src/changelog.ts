/** What changed for the people who run Pixea and for studios, newest first.
 *  The top entry is the version of the app and must match package.json.
 *  See "Versions and the changelog" in AGENTS.md. */
export const areas = [
  "app",
  "orders",
  "delivery",
  "messages",
  "feedback",
  "products",
  "users",
  "finance",
  "settings",
  "galleries",
  "shop",
] as const;
export type Area = (typeof areas)[number];

/** Studios never see changes to the admin. */
export const studioAreas: readonly Area[] = ["galleries", "shop"];

export const kinds = ["new", "improved", "fixed"] as const;
export type Kind = (typeof kinds)[number];

type Change = { area: Area; kind: Kind; sk: string; en: string };
export type Release = { version: string; date: string; changes: Change[] };

export const releases: readonly Release[] = [
  {
    version: "0.20.0",
    date: "2027-01-02",
    changes: [
      {
        area: "orders",
        kind: "new",
        sk: "Problém môžete odložiť do zajtra. Ráno sa vráti medzi ostatné.",
        en: "A problem can be put off until tomorrow. It comes back in the morning.",
      },
      {
        area: "orders",
        kind: "new",
        sk: "Často používané filtre objednávok si uložíte ako pohľad.",
        en: "Save order filters you use often as a view.",
      },
      {
        area: "messages",
        kind: "new",
        sk: "V Nastaveniach si pripravíte odpovede a pri písaní správy ich vložíte jedným výberom.",
        en: "Prepare answers in Settings and insert them while writing a message.",
      },
      {
        area: "finance",
        kind: "new",
        sk: "Pri platbe vidíte meno odosielateľa. Ak sedí suma aj meno, navrhneme správnu objednávku.",
        en: "Payments show the sender’s name. When the amount and the name fit, the right order is suggested.",
      },
      {
        area: "finance",
        kind: "new",
        sk: "Nové pohyby z banky načítate hneď tlačidlom.",
        en: "Read new bank movements right away with a button.",
      },
      {
        area: "finance",
        kind: "new",
        sk: "Hotový mesiac sa pre účtovníctvo uloží sám. Označíte, ktorú verziu už účtovník má.",
        en: "A finished month is saved for accounting by itself. Mark which version the accountant has.",
      },
      {
        area: "users",
        kind: "new",
        sk: "Zákazníka môžete pridať ručne a odovzdať mu košík, ktorý ste mu pripravili.",
        en: "Add a customer by hand and hand over a cart you prepared for them.",
      },
      {
        area: "products",
        kind: "new",
        sk: "Produkt má históriu zmien a predošlú verziu viete obnoviť.",
        en: "Products have a history and you can restore an earlier version.",
      },
      {
        area: "products",
        kind: "improved",
        sk: "Pri produkte vidíte, v koľkých nedokončených košíkoch čaká.",
        en: "Each product shows how many unfinished carts it waits in.",
      },
      {
        area: "app",
        kind: "improved",
        sk: "Prehľad ukazuje objednávky za posledných 7 dní po dňoch.",
        en: "The dashboard shows the last 7 days of orders day by day.",
      },
    ],
  },
  {
    version: "0.19.0",
    date: "2027-01-02",
    changes: [
      {
        area: "galleries",
        kind: "new",
        sk: "Náhľady pre klienta môžu mať cez seba názov vášho štúdia. Kým ho majú, klient fotky nestiahne ani neobjedná tlač.",
        en: "Client previews can carry your studio’s name. While they do, clients can’t download photos or order prints.",
      },
      {
        area: "galleries",
        kind: "new",
        sk: "Galériu môžete chrániť heslom.",
        en: "You can protect a gallery with a password.",
      },
      {
        area: "galleries",
        kind: "new",
        sk: "Klientovi určíte, koľko fotiek má vybrať. V galérii vidí, koľko mu ešte zostáva.",
        en: "Set how many photos a client should pick. The gallery shows them how many are left.",
      },
      {
        area: "galleries",
        kind: "new",
        sk: "Klient môže týždeň pred koncom galérie dostať pripomienku e-mailom, ak si fotky ešte nestiahol.",
        en: "A client can get an email reminder a week before the gallery ends if the photos aren’t downloaded yet.",
      },
      {
        area: "galleries",
        kind: "improved",
        sk: "Fotky pridáte aj do zdieľanej galérie. Nahrávanie pozastavíte a fotky, ktoré tam už sú, preskočíte.",
        en: "You can add photos to a shared gallery, pause an upload and skip photos that are already there.",
      },
      {
        area: "galleries",
        kind: "new",
        sk: "Ku galérii si napíšete poznámku, ktorú vidíte iba vy. V Mojej značke pridáte telefón pre klientov a podpis do správ.",
        en: "Write a note on a gallery that only you can see. In My brand, add a phone number for clients and a signature for messages.",
      },
      {
        area: "shop",
        kind: "new",
        sk: "Objednávky štúdia majú vlastnú stránku s útratou a úsporou za mesiac, faktúrami a tlačidlom Objednať znova. Nájdete ich aj v galérii, z ktorej sú.",
        en: "Studio orders have their own page with the month’s spending and savings, invoices and an Order again button. You also find them in the gallery they came from.",
      },
      {
        area: "shop",
        kind: "new",
        sk: "Tlač môžete poslať priamo klientovi. V balíku nebude faktúra ani cena.",
        en: "You can send prints straight to your client, with no invoice or price in the parcel.",
      },
      {
        area: "orders",
        kind: "new",
        sk: "Expedícia a detail objednávky upozornia na balík, ktorý ide priamo klientovi fotografa a nesmie v ňom byť cena.",
        en: "Dispatch and the order page point out parcels that go straight to a photographer’s client and must not show a price.",
      },
    ],
  },
  {
    version: "0.18.0",
    date: "2027-01-01",
    changes: [
      {
        area: "galleries",
        kind: "new",
        sk: "Klient vám z galérie pošle svoj výber aj s poznámkami k fotkám. Nájdete ho v galérii v časti Výber klienta, stiahnete ho alebo z neho rovno objednáte tlač.",
        en: "Clients can send you their selection with notes on the photos. Find it in the gallery under Client’s selection, download it or order prints from it.",
      },
      {
        area: "galleries",
        kind: "new",
        sk: "Galéria môže mať časti, napríklad Obrad a Hostina. Vzniknú samy, keď nahráte priečinok.",
        en: "A gallery can have parts, such as Ceremony and Reception. They are made for you when you upload a folder.",
      },
      {
        area: "galleries",
        kind: "new",
        sk: "Pri zdieľaní určíte, či klient môže fotky stiahnuť a objednať tlač. Vidíte, či galériu otvoril a fotky stiahol, a odkaz máte aj ako QR kód.",
        en: "When sharing, you decide whether the client can download photos and order prints. You see whether the gallery was opened and downloaded, and get the link as a QR code.",
      },
      {
        area: "galleries",
        kind: "new",
        sk: "Stránka Klienti ukazuje, čo ktorý klient urobil a čo je na rade.",
        en: "The Clients page shows what each client has done and what comes next.",
      },
      {
        area: "shop",
        kind: "new",
        sk: "Môj cenník ukazuje vaše ceny tlače. Doplníte, za koľko predávate, a kalkulačka spočíta ponuku a koľko vám zostane.",
        en: "My price list shows your print prices. Add what you sell for and the calculator works out an offer and what you keep.",
      },
      {
        area: "galleries",
        kind: "improved",
        sk: "Moje galérie majú obrázky, hľadanie a navrchu novinky od klientov. Vzhľad štúdia je na vlastnej stránke Moja značka.",
        en: "My galleries has pictures, search and news from clients on top. Your studio’s look has its own page, My brand.",
      },
      {
        area: "galleries",
        kind: "improved",
        sk: "Klient v galérii vidí, že tlač a doručenie zabezpečuje Pixea a kto ju prevádzkuje.",
        en: "Clients see in the gallery that Pixea prints and delivers, and which company runs it.",
      },
      {
        area: "users",
        kind: "fixed",
        sk: "Admin sa v účte dostane na svoje pripojenia aplikácií. Predtým ho stránka poslala na prehľad.",
        en: "Admins can open their app connections in their account. The page used to send them to the dashboard.",
      },
    ],
  },
  {
    version: "0.17.0",
    date: "2027-01-01",
    changes: [
      {
        area: "finance",
        kind: "new",
        sk: "Platby sú na jednom mieste: prevody, ktoré treba priradiť, nezaplatené objednávky a posledné pohyby na účte. Zákazníkovi môžete platbu pripomenúť e-mailom.",
        en: "Payments are in one place: transfers to link, unpaid orders and the latest bank movements. You can email a customer a payment reminder.",
      },
      {
        area: "finance",
        kind: "improved",
        sk: "Účtovníctvo ukáže, čo ešte chýba do uzávierky mesiaca, a všetky doklady s DPH.",
        en: "Accounting shows what’s left before you can close a month, and every document with its VAT.",
      },
      {
        area: "finance",
        kind: "improved",
        sk: "Marža porovná produkty, zoradí objednávky od najnižšej marže a dá vyskúšať inú cenu.",
        en: "Margin compares products, lists orders from the lowest margin and lets you try another price.",
      },
    ],
  },
  {
    version: "0.16.0",
    date: "2027-01-01",
    changes: [
      {
        area: "products",
        kind: "new",
        sk: "Produkty sú karty s cenou, predajom a maržou. Poradie zmeníte ťahaním, prepínačom ich zákazníkom ukážete alebo skryjete a vidíte, čo ešte chýba.",
        en: "Products are cards with price, sales and margin. Drag them into order, show or hide them with a switch, and see what’s missing.",
      },
      {
        area: "products",
        kind: "improved",
        sk: "V editore nastavíte cenu každého rozmeru, hneď vidíte maržu a produkt tak, ako ho uvidí zákazník. Názov, popis a obrázok upravíte bez JSON.",
        en: "Set a price for each size in the editor and see the margin and the customer’s view straight away. Edit the name, description and picture without JSON.",
      },
    ],
  },
  {
    version: "0.15.0",
    date: "2027-01-01",
    changes: [
      {
        area: "users",
        kind: "improved",
        sk: "Používatelia sa volajú Zákazníci. Vidíte, koľko a kedy naposledy objednali, máte skupiny, export a tlačidlo Napísať.",
        en: "Users are now called Customers. See how much and when they last ordered, with groups, an export and a Write button.",
      },
      {
        area: "users",
        kind: "new",
        sk: "Detail zákazníka ukazuje objednávky, zaplatenú sumu, čo ešte má zaplatiť, dohodnuté ceny s maržou a poznámku pre tím.",
        en: "Customer details show orders, what they paid and still owe, agreed prices with their margin, and a team note.",
      },
    ],
  },
  {
    version: "0.14.0",
    date: "2027-01-01",
    changes: [
      {
        area: "orders",
        kind: "new",
        sk: "Zoznam objednávok ukazuje fotku, obsah, platbu aj doručenie, dá sa filtrovať a exportovať. Viac objednávok posuniete naraz.",
        en: "The order list shows the photo, contents, payment and delivery, with filters and an export. Move several orders at once.",
      },
      {
        area: "orders",
        kind: "improved",
        sk: "Detail objednávky má postup hore, správy pri fotkách a vpravo zákazníka s históriou, maržu a poznámku pre tím.",
        en: "Order details have the process on top, messages next to the photos, and the customer, margin and a team note on the right.",
      },
    ],
  },
  {
    version: "0.13.0",
    date: "2027-01-01",
    changes: [
      {
        area: "app",
        kind: "new",
        sk: "Hľadanie v celej administrácii: hore v paneli alebo cez Ctrl K. Nájde objednávky, zákazníkov, správy, produkty aj nastavenia a nevadí, keď píšete bez diakritiky.",
        en: "Search the whole admin at the top of the panel or with Ctrl K. It finds orders, customers, messages, products and settings, with or without accents.",
      },
      {
        area: "messages",
        kind: "new",
        sk: "Z hľadania rovno napíšete zákazníkovi, príjemca je už vyplnený.",
        en: "Write to a customer straight from the search, with the recipient filled in.",
      },
    ],
  },
  {
    version: "0.12.0",
    date: "2027-01-01",
    changes: [
      {
        area: "feedback",
        kind: "new",
        sk: "Hodnotenia majú prehľad: čo zákazníci chvália a kritizujú, pri ktorom produkte a na čo ste ešte neodpovedali. Témy navrhne Pixea a dajú sa opraviť.",
        en: "Feedback has an overview of what customers praise and criticise, for which product, and what still needs a reply. Pixea guesses the topics and you can correct them.",
      },
      {
        area: "feedback",
        kind: "new",
        sk: "Odmeny ukazujú, koľko zliav sa rozdalo a využilo a koľko stáli. Percento zľavy si nastavíte sami.",
        en: "Rewards show how many discounts were given and used and what they cost. You set the percentage yourself.",
      },
      {
        area: "feedback",
        kind: "improved",
        sk: "Citáciu na web vyberiete označením textu a hneď vidíte, ako bude vyzerať. Karta Na webe ukazuje, čo sa kde zobrazuje.",
        en: "Mark text to pick a quote and see right away how it will look. On the website shows which quote appears where.",
      },
    ],
  },
  {
    version: "0.11.0",
    date: "2027-01-01",
    changes: [
      {
        area: "products",
        kind: "new",
        sk: "Materiál ukazuje, koľko čoho zostáva, na ako dlho to vystačí a čo treba objednať. Stačí zapísať inventúru a dodávky, spotreba sa odpočíta sama po začatí tlače.",
        en: "Materials show what is left, how long it lasts and what to order. Enter counts and deliveries; use is taken off by itself once printing starts.",
      },
      {
        area: "orders",
        kind: "improved",
        sk: "Výroba upozorní, keď na prijaté objednávky nestačí materiál.",
        en: "Production warns when there isn’t enough material for accepted orders.",
      },
    ],
  },
  {
    version: "0.10.0",
    date: "2027-01-01",
    changes: [
      {
        area: "settings",
        kind: "new",
        sk: "Údaje obchodu sú teraz v Nastaveniach, rozdelené do sekcií. Nové sú otváracie hodiny a voľno, časové limity, spôsoby platby, texty e-mailov, tím, prepojenia a spoločná história zmien.",
        en: "Shop details moved to Settings, split into sections. New are opening hours and days off, time limits, payment methods, email texts, the team, connections and one history of changes.",
      },
      {
        area: "finance",
        kind: "new",
        sk: "Marža má farbu podľa hraníc, ktoré si nastavíte. Keď na ňu ukážete, vysvetlí sa a odkáže na nastavenie.",
        en: "Margins are coloured by the limits you set. Point at one to see why and to get to the setting.",
      },
    ],
  },
  {
    version: "0.9.0",
    date: "2027-01-01",
    changes: [
      {
        area: "orders",
        kind: "new",
        sk: "Expedícia vás prevedie balením krok za krokom a ukáže, čo treba zabaliť, čo čaká na zvoz a čo je na ceste. Objednávku nájdete aj naskenovaním kódu.",
        en: "Dispatch takes you through packing step by step and shows what to pack, what waits for pickup and what is on its way. You can also scan a code to find an order.",
      },
      {
        area: "orders",
        kind: "new",
        sk: "Štítky Packety vytlačíte priamo z Pixey, jeden alebo všetky naraz.",
        en: "Print Packeta labels straight from Pixea, one or all at once.",
      },
      {
        area: "orders",
        kind: "improved",
        sk: "E-mail o odoslaní obsahuje číslo zásielky, ak ho poznáme.",
        en: "The email about a sent order includes the parcel number when we have it.",
      },
    ],
  },
  {
    version: "0.8.0",
    date: "2027-01-01",
    changes: [
      {
        area: "orders",
        kind: "new",
        sk: "Výroba ukazuje, čo treba vytlačiť. Jedným tlačidlom stiahnete fotky a začnete, druhým označíte položku za hotovú. Keď je hotové všetko, objednávka sa sama presunie na odoslanie.",
        en: "Production shows what needs printing. One button downloads the photos and starts an item, another marks it as done. Once everything is done, the order moves to dispatch on its own.",
      },
      {
        area: "orders",
        kind: "new",
        sk: "Chybný výtlačok nahlásite vo Výrobe. Objednávka počká, kým ho nevytlačíte znova.",
        en: "Report a spoiled print in Production. The order waits until you print it again.",
      },
      {
        area: "orders",
        kind: "fixed",
        sk: "Výroba sťahuje fotky, ktoré zákazník opravil, nie pôvodné.",
        en: "Production downloads the photos the customer corrected instead of the original ones.",
      },
    ],
  },
  {
    version: "0.7.0",
    date: "2027-01-01",
    changes: [
      {
        area: "orders",
        kind: "new",
        sk: "Kontrola ukazuje nové objednávky jednu po druhej. Dobré fotky prejdú samy, rozhodujete len o neostrých, orezaných alebo chýbajúcich.",
        en: "Photo review shows new orders one after another. Good photos pass on their own, so you only decide about blurry, cropped or missing ones.",
      },
      {
        area: "orders",
        kind: "new",
        sk: "Z Kontroly pošlete zákazníkovi jednu žiadosť o opravu všetkých fotiek alebo objednávku schválite do výroby. Schválenie môžete vrátiť, kým neodíde e-mail.",
        en: "From Photo review, send the customer one request for all corrections or approve the order for production. You can undo an approval until the email leaves.",
      },
    ],
  },
  {
    version: "0.6.0",
    date: "2027-01-01",
    changes: [
      {
        area: "app",
        kind: "improved",
        sk: "Tlačidlá, nadpisy a karty vyzerajú v celej administrácii rovnako. Modré tlačidlo je vždy hlavný krok.",
        en: "Buttons, headings and cards look the same across the admin. The blue button is always the main step.",
      },
      {
        area: "app",
        kind: "improved",
        sk: "Farebný štítok majú len veci, ktoré niekto musí riešiť. Ostatné stavy sú obyčajný text.",
        en: "Only things somebody has to act on get a coloured label. Other states are plain text.",
      },
      {
        area: "finance",
        kind: "improved",
        sk: "Odpad má v Marži vlastnú oranžovú kartu.",
        en: "Waste has its own orange card in Margin.",
      },
      {
        area: "galleries",
        kind: "new",
        sk: "V nastaveniach štúdia si zvolíte farby, písmo, popis a web. Náhľad vidíte hneď a tri štýly vie navrhnúť aj AI.",
        en: "Set your studio's colours, font, tagline and website with a live preview. AI can suggest three styles.",
      },
      {
        area: "users",
        kind: "new",
        sk: "Jeden účet môže byť naraz fotograf aj admin. Roly zmeníte v detaile používateľa.",
        en: "One account can be a photographer and an admin at once. Change roles in the user's details.",
      },
      {
        area: "galleries",
        kind: "improved",
        sk: "Stav galérie je hneď vedľa jej názvu a tlačidlá sú všade rovnaké.",
        en: "A gallery's state is right beside its name and buttons look the same everywhere.",
      },
    ],
  },
  {
    version: "0.5.0",
    date: "2027-01-01",
    changes: [
      {
        area: "app",
        kind: "new",
        sk: "Administrácia má vlastný bočný panel a cestu späť na pixea.sk.",
        en: "The admin has its own side panel and a way back to pixea.sk.",
      },
      {
        area: "app",
        kind: "new",
        sk: "Prehľad ukazuje otvorené objednávky, problémy, správy bez odpovede a otváracie hodiny.",
        en: "The dashboard shows open orders, problems, unanswered messages and opening hours.",
      },
      {
        area: "app",
        kind: "new",
        sk: "Verzia aplikácie a zoznam zmien sú dostupné v dolnej časti panela.",
        en: "The app version and its changes are at the bottom of the panel.",
      },
      {
        area: "orders",
        kind: "new",
        sk: "Zmenu stavu môžete vrátiť späť, kým neodíde e-mail zákazníkovi.",
        en: "You can undo a status change until the customer's email leaves.",
      },
      {
        area: "orders",
        kind: "improved",
        sk: "Údaje o fotke a fotoaparáte sú v tabuľke spolu s ostrosťou tlače.",
        en: "Photo and camera details are in a table with the print sharpness.",
      },
      {
        area: "orders",
        kind: "improved",
        sk: "Odhad materiálu sa odpíše sám po kontrole objednávky.",
        en: "Estimated material is written off once an order passes review.",
      },
      {
        area: "messages",
        kind: "improved",
        sk: "Správy sú rozdelené na nezodpovedané, všetky, čakajúce na odoslanie a odoslané.",
        en: "Messages are split into to answer, all, waiting to send and sent.",
      },
      {
        area: "messages",
        kind: "new",
        sk: "V časti Môj účet si zapnete e-mail o nových objednávkach a správach.",
        en: "Turn on emails about new orders and messages in My account.",
      },
      {
        area: "feedback",
        kind: "improved",
        sk: "Počet hodnotení na schválenie vidíte priamo v paneli.",
        en: "The panel shows how many reviews wait for approval.",
      },
      {
        area: "users",
        kind: "improved",
        sk: "Fotograf je rola so štúdiom a súkromnými galériami. Účet môže mať viac rolí naraz.",
        en: "Photographer is a role with a studio and private galleries. An account can have several roles.",
      },
      {
        area: "galleries",
        kind: "new",
        sk: "Štúdio má vlastný bočný panel s galériami a objednávkami.",
        en: "The studio has its own side panel with galleries and orders.",
      },
      {
        area: "shop",
        kind: "improved",
        sk: "Pokladňa ukáže všetky chýbajúce údaje naraz.",
        en: "Checkout shows every missing field at once.",
      },
    ],
  },
  {
    version: "0.4.0",
    date: "2027-01-01",
    changes: [
      {
        area: "delivery",
        kind: "new",
        sk: "Osobný odber, Packeta a DPD po Slovensku.",
        en: "Local pickup, Packeta and DPD within Slovakia.",
      },
      {
        area: "delivery",
        kind: "fixed",
        sk: "Opravené spojenie s Packetou.",
        en: "Fixed the connection to Packeta.",
      },
    ],
  },
  {
    version: "0.3.0",
    date: "2026-12-31",
    changes: [
      {
        area: "app",
        kind: "improved",
        sk: "Údaje obchodu upravíte na jednom mieste.",
        en: "Shop details are edited in one place.",
      },
      {
        area: "app",
        kind: "new",
        sk: "Administrátori sa môžu prihlásiť cez Google.",
        en: "Administrators can sign in with Google.",
      },
      {
        area: "shop",
        kind: "fixed",
        sk: "Objednávka ostane platná aj počas potvrdzovania fotiek.",
        en: "Orders stay valid while photos are being confirmed.",
      },
    ],
  },
  {
    version: "0.2.0",
    date: "2026-12-29",
    changes: [
      {
        area: "messages",
        kind: "improved",
        sk: "Všetky e-maily majú jednotný vzhľad.",
        en: "Every email has the same design.",
      },
      {
        area: "messages",
        kind: "improved",
        sk: "Pripomienky a ponuky dostanú iba ľudia, ktorí s nimi súhlasili.",
        en: "Reminders and offers go only to people who agreed.",
      },
      {
        area: "shop",
        kind: "improved",
        sk: "Prehľadnejšie kroky objednávky a karty produktov v nej.",
        en: "Clearer order steps and product cards in the order.",
      },
    ],
  },
  {
    version: "0.1.0",
    date: "2026-12-27",
    changes: [
      {
        area: "finance",
        kind: "new",
        sk: "Faktúry, mesačný export pre účtovníctvo a prehľad marže.",
        en: "Invoices, a monthly accounting export and a margin report.",
      },
      {
        area: "finance",
        kind: "new",
        sk: "Párovanie prevodov z Fio banky s objednávkami.",
        en: "Transfers from Fio are matched with orders.",
      },
      {
        area: "feedback",
        kind: "new",
        sk: "Hodnotenia sú súkromné, kým zákazník nesúhlasí so zverejnením.",
        en: "Reviews stay private until the customer agrees to publish them.",
      },
      {
        area: "users",
        kind: "new",
        sk: "Dohodnuté ceny pre overených zákazníkov.",
        en: "Agreed prices for verified customers.",
      },
      {
        area: "shop",
        kind: "improved",
        sk: "Jednoduchší pohyb v objednávke a prihlásení.",
        en: "Simpler steps through the order and sign-in.",
      },
    ],
  },
];

export const version = releases[0].version;

/** The releases one person may read, without the changes meant for others. */
export function visibleReleases(admin: boolean) {
  if (admin) return releases;
  return releases
    .map((release) => ({
      ...release,
      changes: release.changes.filter(({ area }) => studioAreas.includes(area)),
    }))
    .filter(({ changes }) => changes.length);
}

/** A section carries the version of the app that last changed it. */
export function sectionVersions(list: readonly Release[]) {
  return areas.flatMap((area) => {
    const last = list.find(({ changes }) =>
      changes.some((change) => change.area === area),
    );
    return last ? [{ area, version: last.version, date: last.date }] : [];
  });
}

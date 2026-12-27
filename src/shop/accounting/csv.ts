import type { Edition } from "./month";

function row(cells: (string | number | null)[]) {
  return cells
    .map((v) => {
      if (v == null) return "";
      if (typeof v === "number") return (v / 100).toFixed(2).replace(".", ",");
      const safe = /^[\s\uFEFF]*[=+@-]/.test(v) ? "'" + v : v;
      return '"' + safe.replaceAll('"', '""') + '"';
    })
    .join(";");
}
function csv(...rows: Parameters<typeof row>[0][]) {
  return new TextEncoder().encode(
    "\ufeff" + rows.map(row).join("\r\n") + "\r\n",
  );
}
export function csvFiles({ report, revision, generated }: Edition) {
  const { entries, period, totals: t } = report;
  return {
    "suhrn.csv": csv(
      [
        "Obdobie",
        "Vytvorené UTC",
        "Verzia",
        "Mena",
        "Začiatočný zostatok",
        "Faktúry",
        "Opravy",
        "Prevody",
        "Dobierky",
        "Vrátené",
        "Konečný zostatok",
      ],
      [
        period,
        generated,
        revision,
        "EUR",
        t.opening,
        t.supply,
        t.correction,
        t.transfer,
        t.collection,
        t.refund,
        t.closing,
      ],
    ),
    "doklady.csv": csv(
      [
        "Vystavenie",
        "Dodanie",
        "Objednávka",
        "Druh",
        "Číslo",
        "Súvisiaci doklad",
        "Úhrada",
        "Odpočítaný preddavok EUR",
        "Základ po odpočte EUR",
        "DPH po odpočte EUR",
        "Celkom pred odpočtom EUR",
        "Zmena zostatku EUR",
        "Verteco ID",
        "Peppol ID",
        "Doručenie",
        "Hlásenie FS",
        "ID hlásenia",
        "Výsledok hlásenia",
        "Odpoveď C5",
      ],
      ...entries
        .filter((e) => e.id)
        .map((e) => [
          e.date,
          e.supply,
          e.order,
          e.kind,
          e.reference,
          e.related,
          e.payment,
          e.advance,
          e.net,
          e.vat,
          e.cents,
          e.change,
          e.routing?.providerId ?? null,
          e.routing?.messageId ?? null,
          e.routing?.state ?? null,
          e.routing?.reporting ?? null,
          e.routing?.tddId ?? null,
          e.routing?.outcome ?? null,
          e.routing?.response ?? null,
        ]),
    ),
    "platby.csv": csv(
      [
        "Zaúčtovanie",
        "Objednávka",
        "Druh",
        "Pohyb",
        "Oprava",
        "Pôvodná platba",
        "Prijaté EUR",
      ],
      ...entries
        .filter((e) => !e.id)
        .map((e) => [
          e.date,
          e.order,
          e.kind,
          e.reference,
          e.related,
          e.payment,
          -e.change,
        ]),
    ),
    "zostatky.csv": csv(
      ["Objednávka", "Začiatok EUR", "Zmena EUR", "Koniec EUR"],
      ...report.balances.map((b) => [
        b.order,
        b.opening,
        b.closing - b.opening,
        b.closing,
      ]),
    ),
    "na-kontrolu.csv": csv(
      ["Zaúčtovanie", "Pohyb", "Variabilný symbol", "Dôvod", "Mena", "Suma"],
      ...report.exceptions.map((e) => [
        e.date,
        e.reference,
        e.symbol,
        e.reason,
        e.currency,
        e.cents,
      ]),
    ),
  };
}

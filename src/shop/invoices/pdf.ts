import { PDFDocument, rgb, type PDFPage, type PDFFont } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { terms, type Issued } from "./model.ts";

const labels = {
  sk: {
    transfer: "Bankový prevod",
    covered: "Preddavok na položky objednávky",
    reason: "Dôvod opravy",
    previousDate: "Dátum pôvodnej faktúry",
    difference: "Rozdiel",
    issued: "Dátum vystavenia",
    prepaid: "Platba prijatá",
    supplied: "Dátum dodania",
    ref: "Objednávka",
    seller: "Dodávateľ",
    buyer: "Odberateľ",
    item: "Položka",
    qty: "Počet",
    unit: "Za ks bez DPH",
    discount: "Zľava s DPH",
    gross: "S DPH",
    total: "Spolu s DPH",
    net: "Základ dane",
    tax: "DPH 23 %",
    advance: "Započítaný preddavok",
    received: "Uhradené",
    balance: "Zostatok pri vystavení",
    cod: "Dobierka",
    prior: "Pôvodná faktúra",
    before: "Pred opravou",
    after: "Po oprave",
    adjustment: "Rozdiel s DPH",
    page: "Strana",
    sample: "VZOR · Bez účtovnej platnosti",
    taxable: "Po odpočítaní preddavku",
  },
  en: {
    transfer: "Bank transfer",
    covered: "Items covered by the advance",
    reason: "Reason for correction",
    previousDate: "Original issue date",
    difference: "Change",
    issued: "Issue date",
    prepaid: "Payment received",
    supplied: "Supply date",
    ref: "Order",
    seller: "Seller",
    buyer: "Buyer",
    item: "Item",
    qty: "Qty",
    unit: "Unit excl. VAT",
    discount: "Discount incl. VAT",
    gross: "Incl. VAT",
    total: "Total incl. VAT",
    net: "Tax base",
    tax: "VAT 23%",
    advance: "Advance applied",
    received: "Paid",
    balance: "Balance at issue",
    cod: "Cash on delivery",
    prior: "Original invoice",
    before: "Before correction",
    after: "After correction",
    adjustment: "Change incl. VAT",
    page: "Page",
    sample: "SAMPLE · For review only",
    taxable: "After deducting the advance",
  },
};

const ink = rgb(0.055, 0.073, 0.12);
const muted = rgb(0.285, 0.33, 0.42);
const blue = rgb(0.055, 0.26, 0.74);
const line = rgb(0.84, 0.87, 0.93);
const paper = rgb(0.95, 0.97, 1);
type Asset = (path: string) => Promise<Uint8Array>;

export async function renderInvoice(doc: Issued, asset: Asset, sample = false) {
  const d = doc.snapshot;
  const current = d.version === 2 || d.version === 3;
  if (
    (!current && d.version !== 1) ||
    (d.version === 3 &&
      (!d.allocation || !d.original || doc.kind !== "correction")) ||
    (current &&
      (!d.seller.register ||
        !d.archiveThrough ||
        (doc.kind === "advance" && !d.orderLines?.length) ||
        (doc.kind === "correction" &&
          (!d.original?.issueDate ||
            d.original.vatBefore === undefined ||
            d.original.vatAfter === undefined ||
            d.original.vatAfter - d.original.vatBefore !== doc.vatCents)))) ||
    d.lines.reduce((sum, row) => sum + row.grossCents, 0) !== doc.grossCents ||
    doc.netCents + doc.vatCents !== doc.grossCents ||
    doc.grossCents - doc.appliedCents !== doc.balanceCents
  )
    throw Error("Inconsistent invoice");
  const t = labels[d.locale];
  const title = terms[d.locale][doc.kind];
  const pdf = await PDFDocument.create({ updateMetadata: false });
  pdf.setTitle(title + " " + doc.number);
  pdf.setAuthor(d.seller.name);
  pdf.setCreator("Pixea");
  pdf.setProducer("Pixea");
  pdf.setCreationDate(new Date(doc.issuedAt));
  pdf.setModificationDate(new Date(doc.issuedAt));
  pdf.registerFontkit(fontkit);
  const [regular, strong, brand] = await Promise.all(
    ["DejaVuSans.ttf", "DejaVuSans-Bold.ttf", "pixea.png"].map((name) =>
      asset("/invoice/v1/" + name),
    ),
  );
  const normal = await pdf.embedFont(regular, { subset: true });
  const bold = await pdf.embedFont(strong, { subset: true });
  const logo = await pdf.embedPng(brand);
  const format = new Intl.NumberFormat(d.locale, {
    style: "currency",
    currency: "EUR",
  });
  const unit = new Intl.NumberFormat(d.locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  });
  const cash = (cents: number) => format.format(cents / 100);
  const date = (iso: string) =>
    new Intl.DateTimeFormat(d.locale, {
      dateStyle: "medium",
      timeZone: "UTC",
    }).format(new Date(iso));
  const width = 595,
    height = 842,
    left = 40,
    right = 555;
  let page: PDFPage;
  let y = 0;
  function text(
    value: string,
    x: number,
    top: number,
    size = 10,
    font: PDFFont = normal,
    color = ink,
    alignRight = false,
  ) {
    const length = font.widthOfTextAtSize(value, size);
    page.drawText(value, {
      x: x - (alignRight ? length : 0),
      y: height - top - size,
      size,
      font,
      color,
    });
  }
  function rule(top: number) {
    page.drawLine({
      start: { x: left, y: height - top },
      end: { x: right, y: height - top },
      color: line,
      thickness: 0.65,
    });
  }
  function wrap(
    value: string,
    limit: number,
    size: number,
    font: PDFFont = normal,
  ) {
    const lines: string[] = [];
    let current = "";
    for (const word of value.split(/\s+/)) {
      const both = current ? current + " " + word : word;
      if (font.widthOfTextAtSize(both, size) <= limit) {
        current = both;
        continue;
      }
      if (current) lines.push(current);
      current = "";
      for (const token of word) {
        if (font.widthOfTextAtSize(current + token, size) > limit) {
          lines.push(current);
          current = "";
        }
        current += token;
      }
    }
    if (current) lines.push(current);
    return lines;
  }
  function start() {
    page = pdf.addPage([width, height]);
    const colors = current
      ? [
          rgb(50 / 255, 105 / 255, 1),
          rgb(244 / 255, 48 / 255, 114 / 255),
          rgb(1, 198 / 255, 64 / 255),
          rgb(20 / 255, 22 / 255, 28 / 255),
        ]
      : [rgb(0.2, 0.37, 1), rgb(0.94, 0.15, 0.44), rgb(1, 0.75, 0.19)];
    colors.forEach((color, index) => {
      page.drawRectangle({
        x: (index * width) / colors.length,
        y: height - 4,
        width: width / colors.length,
        height: 4,
        color,
      });
    });
    page.drawImage(logo, {
      x: left,
      y: height - 64,
      width: 82,
      height: (82 * logo.height) / logo.width,
    });
    text(title, right, 29, 12, bold, muted, true);
    text(doc.number, right, 48, 20, bold, ink, true);
    if (sample) text(t.sample, 145, 44, 9, bold, blue);
    y = 93;
  }
  function header() {
    text(t.item, left, y, 8, bold, muted);
    for (const [name, x] of [
      [t.qty, 278],
      [t.unit, 368],
      [t.discount, 461],
      [t.gross, right],
    ] as const)
      text(name, x, y, 8, bold, muted, true);
    y += 18;
    rule(y);
  }
  start();
  text(t.ref + " " + d.reference, left, y, 10, bold, blue);
  text(t.issued, right - 236, y, 9, normal, muted);
  text(date(doc.issueDate), right, y, 9, bold, ink, true);
  text(
    doc.kind === "advance" ? t.prepaid : t.supplied,
    right - 236,
    y + 15,
    9,
    normal,
    muted,
  );
  text(date(doc.supplyDate), right, y + 15, 9, bold, ink, true);
  if (current) {
    text(
      d.payment === "collection" ? t.cod : t.transfer + " · VS " + d.reference,
      left,
      y + 15,
      9,
    );
    if (d.original?.issueDate) {
      text(t.previousDate, right - 236, y + 30, 9, normal, muted);
      text(date(d.original.issueDate), right, y + 30, 9, bold, ink, true);
      y += 15;
    }
  }
  if (d.original)
    text(t.prior + " " + d.original.number, left, y + 15, 9, bold);
  y += 44;
  rule(y);
  y += 18;
  function party(
    label: string,
    p: typeof d.seller | typeof d.buyer,
    x: number,
  ) {
    text(label, x, y, 9, bold, muted);
    let at = y + 19;
    for (const part of wrap(p.name, 229, 11, bold)) {
      text(part, x, at, 11, bold);
      at += 15;
    }
    const rows = [
      p.street,
      ...("additional" in p && p.additional ? [p.additional] : []),
      p.zip + " " + p.city + ", " + p.country,
    ];
    if ("companyId" in p) {
      rows.push("IČO " + p.companyId + "   DIČ " + p.taxId);
      if (p.vatId) rows.push("IČ DPH " + p.vatId);
    }
    if (current && "register" in p && p.register)
      rows.push(...p.register.replace(", oddiel ", ",\noddiel ").split("\n"));
    for (const row of rows.flatMap((r) => wrap(r, 228, 9))) {
      text(row, x, at + 3, 9);
      at += 13;
    }
    return at;
  }
  y =
    Math.max(
      party(t.seller, d.seller, left),
      party(t.buyer, d.buyer, right - 236),
    ) + 31;
  if (current && d.original) {
    text(t.reason, left, y, 9, bold, muted);
    y += 18;
    for (const word of wrap(d.original.reason, right - left, 10)) {
      text(word, left, y);
      y += 15;
    }
    y += 8;
    rule(y);
    if (d.version === 3) {
      function creditHeader() {
        y += 14;
        text(t.item, left, y, 9, bold, muted);
        text(t.adjustment, right, y, 9, bold, muted, true);
        y += 22;
      }
      if (y + 90 > 761) start();
      creditHeader();
      for (const entry of d.lines) {
        const words = wrap(entry.label, right - left - 118, 9.5);
        if (y + words.length * 14 + 10 > 761) {
          start();
          creditHeader();
        }
        text(cash(entry.grossCents), right, y, 10, bold, ink, true);
        for (const word of words) {
          text(word, left, y, 9.5);
          y += 14;
        }
        y += 9;
      }
      rule(y);
    }
  } else {
    header();
    for (const entry of d.lines) {
      const words = wrap(entry.label, 195, 9.5);
      const h = Math.max(35, words.length * 14 + 18);
      if (y + h > 761) {
        start();
        header();
      }
      if (y + h > 761) throw Error("Item too long");
      words.forEach((word, index) =>
        text(word, left, y + 10 + index * 14, 9.5),
      );
      const per =
        (entry.grossCents + entry.discountCents) / 123 / entry.quantity;
      text(String(entry.quantity), 278, y + 10, 9, normal, ink, true);
      text(unit.format(per), 368, y + 10, 9, normal, ink, true);
      text(
        entry.discountCents ? cash(-entry.discountCents) : "–",
        461,
        y + 10,
        9,
        normal,
        muted,
        true,
      );
      text(cash(entry.grossCents), right, y + 10, 9, bold, ink, true);
      y += h;
      rule(y);
    }
  }
  if (current && doc.kind === "advance" && d.orderLines) {
    const covered = () => {
      y += 15;
      text(t.covered, left, y, 9, bold, muted);
      y += 20;
    };
    if (y + 88 > 761) start();
    covered();
    for (const entry of d.orderLines) {
      const wrapped = wrap(entry.label, right - left - 64, 9);
      if (y + wrapped.length * 14 + 5 > 761) {
        start();
        covered();
      }
      text(entry.quantity + " ×", left, y, 9, bold);
      for (const row of wrapped) {
        text(row, left + 64, y, 9);
        y += 14;
      }
      y += 5;
    }
    y += 6;
    rule(y);
  }
  if (y + 202 > 769) start();
  y += 18;
  if (current && d.original) {
    const { grossCents, revisedCents, vatBefore, vatAfter } = d.original;
    if (vatBefore === undefined || vatAfter === undefined)
      throw Error("Missing original VAT");
    for (const [label, x] of [
      [t.net, 310],
      [t.tax, 430],
      [t.total, right],
    ] as const)
      text(label, x, y, 9, bold, muted, true);
    y += 25;
    for (const [name, gross, tax, change] of [
      [t.before, grossCents, vatBefore, false],
      [t.after, revisedCents, vatAfter, false],
      [t.difference, doc.grossCents, doc.vatCents, true],
    ] as const) {
      const color = change ? blue : ink;
      const font = change ? bold : normal;
      if (change)
        page!.drawRectangle({
          x: left - 10,
          y: height - y - 28,
          width: right - left + 20,
          height: 38,
          color: paper,
        });
      text(name, left, y, 10, font, color);
      for (const [n, x] of [
        [gross - tax, 310],
        [tax, 430],
        [gross, right],
      ] as const)
        text(cash(n), x, y, 10, font, color, true);
      y += 32;
    }
  } else {
    const amount = (name: string, value: number) => {
      text(name, 310, y, 9, normal, muted);
      text(cash(value), right, y, 10, normal, ink, true);
      y += 18;
    };
    if (d.original) {
      text(t.before, left, y, 9, normal, muted);
      text(cash(d.original.grossCents), left, y + 15, 11, bold);
      text(t.after, left, y + 42, 9, normal, muted);
      text(cash(d.original.revisedCents), left, y + 57, 11, bold);
    }
    amount(t.net, doc.netCents);
    amount(t.tax, doc.vatCents);
    if (!d.original) {
      amount(t.total, doc.grossCents);
      if (d.advance) {
        text(t.advance, left, y - 54, 9, normal, muted);
        text(d.advance.number, left, y - 39, 10, bold);
        amount(t.advance, -d.advance.cents);
        text(t.taxable, left, y - 25, 9, normal, muted);
        text(
          t.net +
            "   " +
            cash(doc.netCents - d.advance.cents + d.advance.vatCents),
          left,
          y - 10,
          9,
        );
        text(
          t.tax + "   " + cash(doc.vatCents - d.advance.vatCents),
          left,
          y + 4,
          9,
        );
      } else if (doc.appliedCents) amount(t.received, -doc.appliedCents);
    }
    y += 9;
    page!.drawRectangle({
      x: 296,
      y: height - y - 45,
      width: right - 296 + 12,
      height: 45,
      color: paper,
    });
    const due = d.original
      ? t.adjustment
      : d.payment === "collection" && doc.balanceCents > 0
        ? t.cod
        : t.balance;
    text(due, 308, y + 15, 9, bold, blue);
    text(cash(doc.balanceCents), right, y + 12, 13, bold, blue, true);
  }
  const pages = pdf.getPages();
  for (const [index, sheet] of pages.entries()) {
    page = sheet;
    rule(786);
    text("pixea.sk", left, 798, 9, bold);
    text(t.ref + " " + d.reference, left + 77, 798, 9, normal, muted);
    text(
      t.page + " " + (index + 1) + " / " + pages.length,
      right,
      798,
      9,
      normal,
      muted,
      true,
    );
  }
  return pdf.save({ objectsPerTick: 1000 });
}

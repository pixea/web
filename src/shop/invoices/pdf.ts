import { PDFDocument, rgb, type PDFPage, type PDFFont } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { terms, type Issued } from "./model.ts";

const labels = {
  sk: {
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
  if (
    d.version !== 1 ||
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
    [rgb(0.2, 0.37, 1), rgb(0.94, 0.15, 0.44), rgb(1, 0.75, 0.19)].forEach(
      (color, index) => {
        page.drawRectangle({
          x: (index * width) / 3,
          y: height - 4,
          width: width / 3,
          height: 4,
          color,
        });
      },
    );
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
  header();
  for (const entry of d.lines) {
    const words = wrap(entry.label, 195, 9.5);
    const h = Math.max(35, words.length * 14 + 18);
    if (y + h > 761) {
      start();
      header();
    }
    if (y + h > 761) throw Error("Item too long");
    words.forEach((word, index) => text(word, left, y + 10 + index * 14, 9.5));
    const per = (entry.grossCents + entry.discountCents) / 123 / entry.quantity;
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
  if (y + 202 > 769) start();
  y += 18;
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

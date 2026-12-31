import { prepare } from "../../src/shop/invoices/model.ts";
import { defaults } from "../../src/lib/shop-details.ts";
import { ubl } from "../../src/shop/verteco/ubl.ts";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";

export const now = Date.parse("2027-01-10T10:00:00Z");
export const checkout = {
  email: "billing@example.invalid",
  payment: "transfer",
  delivery: "courier",
  billing: {
    type: "business",
    name: "Test <A> & B",
    street: "Testovacia 2",
    city: "Prešov",
    country: "SK",
    zip: "080 01",
    companyId: "00000000",
    taxId: "0000000000",
    vatId: "SK0000000000",
  },
};
const line = {
  item: {
    id: "item",
    productId: "photos",
    size: { dimensions: [100, 150] },
    files: { items: [{ pieces: 100 }] },
  },
  perPhoto: true,
  name: { sk: "Fotografie", en: "Prints" },
  options: { sk: ["Matné"], en: ["Matte"] },
  quantity: 100,
  cents: 2850,
  beforeReward: 3000,
};
export const snapshot = {
  invoicePolicy: "PX-SK-1",
  terms: {
    invoiceDelivery: "pdf-and-paper-v1",
    accepted: "2027-01-01T10:00:00Z",
    version: "b".repeat(64),
  },
  locale: "sk",
  checkout,
  deliveryFee: 150,
  paymentFee: 0,
  lines: [line],
  total: 3000,
};
export const sale = {
  id: "1",
  reference: "0000000001",
  status: "new",
  revision: 0,
  created: "2027-01-01T10:00:00Z",
  email: checkout.email,
  snapshot: JSON.stringify(snapshot),
  total: 3000,
  paid: 1,
  settledBy: "staff",
  settledAt: "2027-01-02T10:00:00Z",
  settledCents: 1200,
  cancelledAt: null,
};
export const supply = { kind: "supply", supplyDate: "2027-01-09" };
export const credit = (ref) => ({
  kind: "correction",
  originalId: ref.id,
  previousId: ref.id,
  total: 2600,
  reason: "Oprava ceny fotografií a dopravy",
  allocation: {
    version: 1,
    products: [{ productId: "photos", itemId: "item", cents: 300 }],
    deliveryCents: 100,
    paymentCents: 0,
  },
});
export function examples() {
  const docs = [];
  for (const request of [{ kind: "advance" }, supply, () => credit(docs[1])]) {
    const item = prepare(
      sale,
      typeof request === "function" ? request() : request,
      docs,
      now,
      defaults.seller,
      "verteco",
    );
    docs.push({
      ...item,
      id: crypto.randomUUID(),
      number: item.series + "-000001",
    });
  }
  return docs;
}
export const testBank = "SK31 1200 0000 1987 4263 7541".replaceAll(" ", "");
if (process.env.PIXEA_UBL_FIXTURES)
  for (const doc of examples())
    await writeFile(
      join(process.env.PIXEA_UBL_FIXTURES, doc.kind + ".ubl.xml"),
      ubl(doc, testBank).payload,
    );

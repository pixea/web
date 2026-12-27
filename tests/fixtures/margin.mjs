import { issue } from "../../src/shop/invoices/ledger.ts";
import { vat } from "../../src/shop/invoices/model.ts";

const email = "materials@example.invalid";
export const print = (productId, cents, id = productId) => ({
  perPhoto: true,
  quantity: 1,
  item: {
    id,
    productId,
    size: { dimensions: [100, 150] },
    files: {
      items: [
        { id, name: "lake.jpg", size: 4, s3Key: "private/" + id, pieces: 1 },
      ],
    },
  },
  name:
    productId === "print"
      ? { en: "Photo prints", sk: "Fotografie" }
      : { en: "Fine art prints", sk: "Umelecká tlač" },
  options: { sk: [], en: [] },
  cents,
});
export const cost = (itemId, cents) => ({
  itemId,
  cents,
  entries: [
    { name: "Paper", unit: "sheet", quantity: 1, unitCost: cents / 100 },
  ],
});

export async function job(
  db,
  id,
  lines,
  {
    supplyDate,
    reference,
    estimates,
    actuals,
    cancelledAt,
    deliveryFee = 0,
    paymentFee = 0,
    created = "2026-01-01T10:00:00.000Z",
    paid = false,
    advance = false,
  } = {},
) {
  const snapshot = {
    invoicePolicy: "PX-SK-1",
    terms: {
      version: "b".repeat(64),
      accepted: created,
      invoiceDelivery: "pdf-and-paper-v1",
    },
    locale: "sk",
    checkout: {
      email,
      phone: "+421 900 000 000",
      delivery: "zbox",
      point: "Z001",
      payment: paymentFee ? "collection" : "transfer",
      address: {
        street: "Testovacia 1",
        city: "Prešov",
        zip: "080 01",
        additional: "",
      },
      billing: {
        type: "private",
        name: "Júlia Testová",
        street: "Testovacia 1",
        city: "Prešov",
        zip: "080 01",
        country: "SK",
      },
    },
    total: lines.reduce(
      (sum, line) => sum + line.cents,
      deliveryFee + paymentFee,
    ),
    deliveryFee,
    paymentFee,
    lines,
    destination: "Z-BOX 01",
  };
  await db
    .prepare(
      `
    INSERT INTO "order" (id,created,reference,email,total,snapshot,materialEstimates,
    materialActuals,cancelledAt,paid,settledAt,settledCents,settledBy,status)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    )
    .bind(
      id,
      created,
      reference,
      email,
      snapshot.total,
      JSON.stringify(snapshot),
      estimates ? JSON.stringify(estimates) : null,
      actuals ? JSON.stringify(actuals) : null,
      cancelledAt ?? null,
      Number(paid),
      paid ? created : null,
      paid ? snapshot.total : null,
      paid ? "staff" : null,
      supplyDate ? "delivered" : "new",
    )
    .run();
  if (advance)
    await issue(db, id, { kind: "advance" }, "staff", Date.parse(created));
  if (supplyDate)
    return issue(
      db,
      id,
      { kind: "supply", supplyDate },
      "staff",
      Date.parse(supplyDate + "T15:00:00Z"),
    );
}
export async function credit(db, supply, total, previous = supply, allocation) {
  const id = crypto.randomUUID();
  const issued = new Date(
    Date.parse(supply.supplyDate + "T16:00:00Z") + 32 * 86400000,
  ).toISOString();
  const reason = "Zníženie ceny";
  if (allocation)
    return issue(
      db,
      supply.orderId,
      {
        kind: "correction",
        originalId: supply.id,
        previousId: previous.id,
        total,
        reason,
        allocation,
      },
      "staff",
      Date.parse(issued),
    );
  const before = previous.snapshot.original?.revisedCents ?? supply.grossCents;
  const gross = total - before;
  const tax = vat(total) - vat(before);
  const snapshot = {
    ...supply.snapshot,
    lines: [
      { label: reason, quantity: 1, grossCents: gross, discountCents: 0 },
    ],
    original: {
      number: supply.number,
      grossCents: before,
      revisedCents: total,
      issueDate: supply.issueDate,
      vatBefore: vat(before),
      vatAfter: vat(total),
      reason,
    },
  };
  await db
    .prepare(
      `
    INSERT INTO invoice (id,orderId,kind,originalId,sellerId,series,sequence,number,event,
      issuedAt,issuedBy,issueDate,supplyDate,netCents,vatCents,grossCents,appliedCents,balanceCents,snapshot)
    SELECT ?,orderId,'correction',id,sellerId,'PX-D-2026',seq,printf('PX-D-2026-%06d',seq),?,
      ?,'staff',?,supplyDate,?,?,?,0,?,?
    FROM invoice, (SELECT count(*)+1 seq FROM invoice WHERE kind='correction')
    WHERE id=?
  `,
    )
    .bind(
      id,
      "correction:" + supply.orderId + ":" + previous.id,
      issued,
      issued.slice(0, 10),
      gross - tax,
      tax,
      gross,
      gross,
      JSON.stringify(snapshot),
      supply.id,
    )
    .run();
  return { id, snapshot };
}

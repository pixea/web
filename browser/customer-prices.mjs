import test from "node:test";
import assert from "node:assert/strict";
import { purchase } from "./purchase.mjs";

test("staff compare real variants, save and remove one customer's price and a change reopens the buyer's review", async (t) => {
  const shots = process.env.PRICE_SHOTS;
  const { db, mf, admin, customer, shot, errors, mail } = await purchase(
    t,
    shots,
  );
  const config = [
    {
      id: "finish",
      type: "radio-card",
      required: true,
      default: "matte",
      name: { en: "Finish", sk: "Povrch" },
      options: [
        {
          id: "matte",
          name: { en: "Matte", sk: "Matný" },
          price: { type: "fixed", cost: 0, margin: 0 },
        },
        {
          id: "gloss",
          name: { en: "Gloss", sk: "Lesklý" },
          price: { type: "fixed", cost: 0, margin: 0 },
        },
      ],
    },
  ];
  const rules = [
    {
      name: "Private stock",
      unit: "sheets",
      quantity: 1,
      unitCost: 12,
      dimensions: [100, 150],
      choices: [{ id: "finish", value: "matte" }],
    },
  ];
  await db
    .prepare(
      "UPDATE product SET size=?,configuration=?,pricing=?,materialRules=? WHERE id='sample'",
    )
    .bind(
      JSON.stringify({
        options: [
          { dimensions: [100, 150], common: true },
          { dimensions: [150, 200] },
        ],
      }),
      JSON.stringify(config),
      JSON.stringify({ formula: "files.totalPieces * 20" }),
      JSON.stringify(rules),
    )
    .run();
  const bucket = await mf.getR2Bucket("PHOTOS");
  await bucket.put("original/test/lake", "jpeg");
  const content = {
    id: crypto.randomUUID(),
    saved: new Date().toISOString(),
    items: [
      {
        id: "print",
        productId: "sample",
        size: { dimensions: [100, 150] },
        configuration: [{ id: "finish", value: "matte" }],
        files: {
          pieces: 5,
          items: [
            {
              id: "file",
              name: "Lake.jpg",
              s3Key: "test/lake",
              pieces: 5,
              size: 4,
              hasThumbnail: false,
            },
          ],
        },
      },
    ],
  };
  await db
    .prepare("UPDATE user SET cart=? WHERE id='customer'")
    .bind(JSON.stringify(content))
    .run();
  // Only professionals have their own prices.
  await db
    .prepare("INSERT INTO photographer(userId,enabled) VALUES('customer',1)")
    .run();
  const prices = admin.locator("#prices");
  const rate = prices.locator("input[name=percent]");
  const buyer = customer.locator("main");
  const en = "/en/users/customer";
  const sk = "/sk/pouzivatelia/customer";
  const secrets =
    /Private stock|unitCost\\?":\s*\d|materialRules|materialEstimates|customerPrice\\?":/;
  const capture = async (name, width) => {
    await admin.setViewportSize({ width, height: 1120 });
    await admin.evaluate(async () => await document.fonts.ready);
    assert.ok(
      await admin.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    );
    if (shots)
      await prices.screenshot({
        path: shots + "/" + name + "-" + width + ".png",
        animations: "disabled",
      });
  };
  assert.equal(
    (await customer.request.get(en, { maxRedirects: 0 })).status(),
    307,
  );
  await admin.goto(sk);
  await rate.fill("50");
  await prices.getByLabel("Počet výtlačkov").fill("5");
  await prices.getByText(/Cena je nižšia/).waitFor();
  assert.match(await prices.innerText(), /100,00[^]*60,00[^]*50,00/);
  await capture("sk-cost", 390);
  await admin.emulateMedia({ colorScheme: "dark" });
  await capture("sk-dark", 320);
  await admin.emulateMedia({ colorScheme: "light" });
  await prices.getByLabel("Povrch").selectOption("gloss");
  await prices.getByText("Neznámy").waitFor();
  await capture("sk-unknown", 390);
  await prices.getByRole("button", { name: "Uložiť zľavu" }).click();
  await prices.getByRole("button", { name: "Uložené" }).waitFor();
  await admin.goto(en);
  assert.equal(await rate.inputValue(), "50");
  await prices.getByLabel("Prints").fill("5");
  await prices.getByText(/below the estimated/).waitFor();
  await capture("en-cost", 1280);
  await prices.getByLabel("Size").selectOption("1");
  await prices.getByText("Unknown").waitFor();
  await prices.getByLabel("Size").selectOption("0");
  await customer.goto("/en/order");
  await buyer
    .getByText(/−50\s*%/)
    .first()
    .waitFor();
  assert.match(await buyer.innerText(), /50\.00/);
  await shot(customer, "en-editor", 1280);
  await customer.goto("/en/order?bag=1");
  await buyer.getByText(/Your discount · 50%/).waitFor();
  const line = buyer
    .locator("section")
    .filter({ has: customer.getByRole("heading", { name: "Photo print" }) })
    .last();
  assert.match(await line.innerText(), /50\.00[^]*100\.00[^]*−50%/);
  await buyer.locator("select[name=point]").selectOption("Z001");
  await shot(customer, "en-bag", 390);
  const review = buyer.getByRole("button", { name: "Review order" });
  const place = buyer.getByRole("button", {
    name: "Order with obligation to pay",
  });
  await review.click();
  await buyer.getByRole("checkbox").check();
  await place.waitFor();
  await rate.fill("10");
  await prices.getByRole("button", { name: "Save discount" }).click();
  await prices.getByRole("button", { name: "Saved", exact: true }).waitFor();
  await place.click();
  await review.waitFor();
  await buyer.getByText(/Your discount · 10%/).waitFor();
  assert.match(await line.innerText(), /90\.00[^]*100\.00[^]*−10%/);
  assert.equal(
    await db.prepare('SELECT count(*) n FROM "order"').first("n"),
    0,
  );
  await review.click();
  await buyer.getByRole("checkbox").check();
  await shot(customer, "en-review", 1280);
  await place.click();
  await customer.waitForURL(/\/receipt\//);
  const accepted = await db.prepare('SELECT * FROM "order"').first();
  assert.equal(accepted.total, 9250);
  assert.equal(JSON.parse(accepted.snapshot).lines[0].customerPercent, 10);
  assert.doesNotMatch(accepted.snapshot, secrets);
  assert.doesNotMatch(JSON.stringify(mail), secrets);
  await customer.goto("/sk/potvrdenie/" + accepted.id);
  await buyer.getByText(/Vaša zľava · 10\s*%/).waitFor();
  assert.match(await buyer.innerText(), /90,00[^]*100,00[^]*−10\s*%/);
  await shot(customer, "sk-receipt", 390);
  await prices.getByRole("button", { name: "Remove discount" }).click();
  await prices.getByRole("button", { name: "Save discount" }).waitFor();
  assert.equal(await rate.inputValue(), "");
  await customer.reload();
  await buyer.getByText(/Vaša zľava · 10\s*%/).waitFor();
  await db
    .prepare("UPDATE user SET cart=? WHERE id='customer'")
    .bind(JSON.stringify(content))
    .run();
  await customer.goto("/en/order?bag=1");
  await buyer
    .getByText(/102\.50/)
    .first()
    .waitFor();
  assert.doesNotMatch(await buyer.innerText(), /Your discount/);
  for (const path of [
    "/en/order",
    "/en/order?bag=1",
    "/en/receipt/" + accepted.id,
  ]) {
    const response = await customer.request.get(path);
    assert.doesNotMatch(await response.text(), secrets);
  }
  await db
    .prepare(
      `INSERT INTO product (id,name,slug,size,status,files,pricing,image,configuration)
      SELECT 'fine','{"en":"Fine art print","sk":"Umelecká tlač"}',
        '{"en":"fine-art","sk":"umelecka-tlac"}',size,status,files,pricing,image,configuration
      FROM product WHERE id='sample'`,
    )
    .run();
  const fine = structuredClone(content.items[0]);
  fine.id = "fine";
  fine.productId = "fine";
  fine.files.pieces = fine.files.items[0].pieces = 2;
  await db
    .prepare("UPDATE user SET cart=? WHERE id='customer'")
    .bind(JSON.stringify({ ...content, items: [...content.items, fine] }))
    .run();
  await admin.reload();
  for (const [product, percent] of [
    ["sample", 10],
    ["fine", 20],
  ]) {
    await prices
      .getByRole("combobox", { name: "Product" })
      .selectOption(product);
    await rate.fill(String(percent));
    await prices.getByRole("button", { name: "Save discount" }).click();
    await prices.getByRole("button", { name: "Saved", exact: true }).waitFor();
  }
  await customer.goto("/en/order?bag=1");
  await buyer.getByText("Your discount", { exact: true }).waitFor();
  const mixed = await buyer.innerText();
  assert.match(mixed, /90\.00[^]*100\.00[^]*−10%/);
  assert.match(mixed, /32\.00[^]*40\.00[^]*−20%/);
  assert.match(mixed, /18\.00[^]*124\.50/);
  await shot(customer, "en-mixed", 390);
  assert.deepEqual(errors, []);
});

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { purchase } from "./purchase.mjs";
import { day } from "../src/shop/invoices/model.ts";
import {
  job,
  print as samplePrint,
  cost,
  credit,
} from "../tests/fixtures/margin.mjs";

test("private material prices, quote coverage, actual costs and margin", async (t) => {
  const { db, origin, mf, mail, admin, customer, errors, shot } =
    await purchase(t, process.env.MATERIAL_SHOTS);
  const main = admin.locator("main");
  const label = (name) => main.getByLabel(name, { exact: true });
  const click = (name) =>
    main.getByRole("button", { name, exact: true }).click();
  const capture = async (name, width) => {
    await shot(admin, name, width);
    if (name.startsWith("usage-") && process.env.MATERIAL_SHOTS) {
      const usage = main.locator("#materials");
      const { height } = await usage.boundingBox();
      await admin.setViewportSize({ width, height: Math.ceil(height) + 120 });
      await usage.evaluate((el) =>
        el.scrollIntoView({ block: "start", behavior: "instant" }),
      );
      assert.ok(
        await usage.evaluate(
          (el) => el.getBoundingClientRect().bottom <= innerHeight,
        ),
      );
      await admin.screenshot({
        path: `${process.env.MATERIAL_SHOTS}/${name}-section-${width}.png`,
        animations: "disabled",
      });
    }
  };
  const lookup = () =>
    db.prepare("SELECT * FROM product WHERE id='sample'").first();
  const configuration = [
    {
      id: "finish",
      type: "radio-card",
      name: { en: "Finish", sk: "Povrch" },
      required: true,
      default: "matte",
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
  await db
    .prepare(
      "UPDATE product SET size=?,configuration=?,pricing=? WHERE id='sample'",
    )
    .bind(
      JSON.stringify({
        options: [
          { dimensions: [100, 150], common: true },
          { dimensions: [150, 200] },
        ],
      }),
      JSON.stringify(configuration),
      JSON.stringify({ formula: "materialCost + files.totalPieces * 6" }),
    )
    .run();
  await db
    .prepare(
      `INSERT INTO product (id, name, slug, size, status, files, pricing)
      VALUES ('panel','{"en":"Panel","sk":"Panel"}','{"en":"panel","sk":"panel"}',
      '{"options":[{"dimensions":[200,300]}]}','active','{"piecePerFile":false}',
      '{"formula":"files.totalPieces * 3"}')`,
    )
    .run();
  await admin.goto("/en/products/sample");
  await main.getByRole("button", { name: "Materials", exact: true }).click();
  await click("Add material");
  await label("Material").fill("Cotton 025");
  await label("Unit").fill("sheets");
  await label("Per print").fill("1");
  await label("€ per unit").fill("4");
  await main
    .getByRole("combobox", { name: "Size" })
    .selectOption({ label: "100 × 150 mm" });
  await main
    .getByRole("combobox", { name: "Finish" })
    .selectOption({ label: "Matte" });
  await label("Prints").fill("5");
  assert.equal(await main.getByText("Unavailable", { exact: true }).count(), 3);
  assert.match(
    await main.locator("tbody tr").first().innerText(),
    /20\.00.*50\.00/,
  );
  const rows = main.locator("tbody tr");
  await label("Prints").fill("0");
  assert.equal(await rows.count(), 0);
  await main.getByRole("alert").filter({ hasText: "whole number" }).waitFor();
  await label("Prints").fill("5");
  await main
    .getByRole("button", { name: "Sizes and prices", exact: true })
    .click();
  await capture("gaps", 390);
  await main.getByRole("button", { name: /Review costs/ }).click();
  const gaps = main.getByRole("checkbox", { name: /Only missing rules/ });
  assert.equal(await gaps.isChecked(), true);
  assert.equal(await rows.count(), 3);
  assert.equal(
    await main
      .locator("#price-preview")
      .evaluate((el) => el === document.activeElement),
    true,
  );
  await label("Prints").fill("5");
  await click("Add material for 100 × 150 mm · Gloss");
  assert.equal(await main.locator("select").nth(2).inputValue(), "0");
  assert.equal(await main.locator("select").nth(3).inputValue(), "1");
  assert.equal(
    await label("Material")
      .last()
      .evaluate((el) => el === document.activeElement),
    true,
  );
  await label("Material").last().fill("Gloss 015");
  await label("Unit").last().fill("sheets");
  await label("Per print").last().fill("1");
  await click("Save");
  assert.equal(
    await label("€ per unit")
      .last()
      .evaluate((el) => el.validity.valueMissing),
    true,
  );
  assert.equal((await lookup()).materialRules, null);
  await label("€ per unit").last().fill("0");
  assert.equal(await label("Prints").inputValue(), "5");
  assert.equal(await gaps.isChecked(), false);
  assert.match(await rows.nth(1).innerText(), /0\.00.*30\.00/);
  assert.equal(await main.getByText("Unavailable", { exact: true }).count(), 2);
  await click("Save");
  await main.getByText("Saved", { exact: true }).waitFor();
  await capture("coverage");
  const saved = await lookup();
  const [rule, free] = JSON.parse(saved.materialRules);
  assert.deepEqual(rule.choices, [{ id: "finish", value: "matte" }]);
  assert.deepEqual(rule.dimensions, [100, 150]);
  assert.deepEqual(free.choices, [{ id: "finish", value: "gloss" }]);
  assert.deepEqual(free.dimensions, [100, 150]);
  assert.equal(free.unitCost, 0);
  await main
    .getByRole("button", { name: "Sizes and prices", exact: true })
    .click();
  await label("Width (mm)").first().fill("105");
  await main
    .getByRole("button", { name: /missing or outdated settings/ })
    .click();
  const removed = main.locator('select[aria-invalid="true"]');
  assert.equal(await removed.count(), 2);
  assert.equal(
    await main.getByRole("combobox", { name: "Size · 100 × 150 mm" }).count(),
    2,
  );
  await capture("removed", 390);
  await click("Save");
  await admin
    .locator(".toast-viewport li")
    .filter({ hasText: "Check Materials" })
    .waitFor();
  assert.deepEqual(await lookup(), saved);
  for (let n = 0; n < 2; n++)
    await removed.first().selectOption({ label: "105 × 150 mm" });
  assert.equal(await removed.count(), 0);
  assert.equal(await rows.count(), 4);
  await admin.goto("/sk/produkty/sample");
  await capture("gaps-sk", 390);
  await capture("settings-sk", 320);
  await main.getByRole("button", { name: "Materiály", exact: true }).click();
  await label("Výtlačky").fill("5");
  await capture("coverage-sk", 390);
  await admin.emulateMedia({ colorScheme: "dark" });
  await main.getByRole("checkbox", { name: /Len bez pravidla/ }).check();
  assert.equal(await rows.count(), 2);
  await capture("missing-sk-dark", 320);
  const unit = await label("Jednotka").first().boundingBox();
  const remove = await main
    .getByRole("button", { name: "Odstrániť materiál" })
    .first()
    .boundingBox();
  assert.ok(unit.x + unit.width < remove.x);
  assert.ok(remove.width >= 40 && remove.height >= 40);
  await admin.emulateMedia({ colorScheme: "light" });
  await admin.goto("/en/products/panel");
  assert.equal(
    await main.getByRole("button", { name: /Review costs/ }).count(),
    0,
  );
  await main.getByRole("button", { name: "Materials", exact: true }).click();
  await label("Sets").fill("2");
  assert.match(await rows.first().innerText(), /Missing.*6\.00/);
  await admin.setViewportSize({ width: 1280, height: 940 });
  const privacy =
    /Gloss 015|Cotton 025|materialCost|unitCost\\?":\d|materialRules|materialEstimates|materialActuals|Binding wire/;
  const photos = await mf.getR2Bucket("PHOTOS");
  const files = [];
  for (const pieces of [2, 3]) {
    const s3Key = "job/" + crypto.randomUUID();
    await photos.put("original/" + s3Key, "jpeg");
    files.push({
      id: crypto.randomUUID(),
      s3Key,
      pieces,
      size: 4,
      name: "Lake-" + pieces + ".jpg",
      hasThumbnail: false,
    });
  }
  const cart = {
    id: crypto.randomUUID(),
    saved: new Date().toISOString(),
    items: [
      {
        id: "print-line",
        productId: "sample",
        files: { items: files, pieces: 1 },
      },
      {
        id: "panel-line",
        productId: "panel",
        files: { items: [files[0]], pieces: 2 },
      },
    ],
  };
  await db
    .prepare("UPDATE user SET cart=? WHERE id='customer'")
    .bind(JSON.stringify(cart))
    .run();
  const bag = "/en/order?bag=1";
  for (const path of [
    bag,
    "/en/product/photo-print",
    "/en/order/item/print-line?productId=sample",
  ]) {
    const response = await customer.request.get(path);
    assert.equal(response.status(), 200);
    assert.equal((await response.text()).match(privacy)?.[0], undefined, path);
  }
  await customer.goto(bag);
  const shop = customer.locator("main");
  assert.match(await shop.innerText(), /50\.00/);
  const review = shop.getByRole("button", { name: "Review order" });
  const place = shop.getByRole("button", {
    name: "Order with obligation to pay",
  });
  await shop.locator('select[name="point"]').selectOption("Z001");
  await review.click();
  await shop.getByRole("checkbox").check();
  await place.waitFor();
  await db
    .prepare("UPDATE product SET materialRules=NULL WHERE id='sample'")
    .run();
  await place.click();
  await review.waitFor({ state: "detached" });
  await place.waitFor({ state: "detached" });
  assert.equal(
    await db.prepare('SELECT count(*) n FROM "order"').first("n"),
    0,
  );
  await db
    .prepare("UPDATE product SET materialRules=? WHERE id='sample'")
    .bind(saved.materialRules)
    .run();
  await customer.reload();
  await review.click();
  await shop.getByRole("checkbox").check();
  await place.click();
  await customer.waitForURL(/\/receipt\//);
  const order = await db.prepare('SELECT * FROM "order"').first();
  const estimates = JSON.parse(order.materialEstimates);
  assert.equal(estimates.length, 1);
  assert.equal(estimates[0].cents, 2000);
  assert.equal(order.total, 5850);
  assert.doesNotMatch(order.snapshot, privacy);
  await db
    .prepare("UPDATE product SET materialRules=? WHERE id='sample'")
    .bind(JSON.stringify([{ ...rule, unitCost: 7 }]))
    .run();
  const route = "/en/orders/" + order.id;
  const actuals = async () =>
    JSON.parse(
      await db
        .prepare('SELECT materialActuals FROM "order" WHERE id=?')
        .bind(order.id)
        .first("materialActuals"),
    );
  await admin.goto(route);
  const usage = main
    .locator("#materials details")
    .filter({ has: admin.getByText("Actual usage", { exact: true }) });
  const materials = main.locator("#materials > summary");
  const print = usage.first();
  const panel = usage.last();
  await materials.click();
  await print.locator("summary").click();
  assert.equal(await print.getByLabel("€ per unit").inputValue(), "4");
  await click("Confirm estimate");
  await print.getByText("Saved", { exact: true }).waitFor();
  assert.deepEqual(await actuals(), estimates);
  const manifest = JSON.parse(
    readFileSync(".next/server/server-reference-manifest.json", "utf8"),
  );
  const [action] = Object.entries(manifest.node).find(
    ([, v]) => v.exportedName === "recordMaterials",
  );
  const record = async (page, id, previous, patch = {}) => {
    const response = await page.request.post(route, {
      headers: {
        "next-action": action,
        "content-type": "text/plain;charset=UTF-8",
        accept: "text/x-component",
        origin,
      },
      data: JSON.stringify([
        order.id,
        id,
        previous,
        [{ ...estimates[0].entries[0], ...patch }],
      ]),
    });
    assert.equal(response.status(), 200);
    return response.text();
  };
  assert.match(await record(customer, "panel-line", null), /forbidden/);
  assert.match(await record(admin, "print-line", null), /stale/);
  assert.match(await record(admin, "unknown", null), /invalid/);
  for (const key of ["unitCost", "quantity"])
    assert.match(
      await record(admin, "panel-line", null, { [key]: -1 }),
      /invalid/,
    );
  assert.deepEqual(await actuals(), estimates);
  await panel.locator("summary").click();
  await panel.getByLabel("Material", { exact: true }).fill("Binding wire");
  await panel.getByLabel("Unit", { exact: true }).fill("m");
  await panel.getByLabel("Quantity", { exact: true }).fill("2");
  await panel.getByLabel("€ per unit").fill("0");
  await capture("usage-partial", 390);
  await capture("usage-partial-narrow", 320);
  await click("Save usage");
  await panel.getByText("Saved", { exact: true }).waitFor();
  await admin.goto("/sk/objednavky");
  await capture("queue-sk", 390);
  await admin.goto("/en/orders");
  await capture("queue");
  await admin.getByRole("link", { name: "Margin", exact: true }).click();
  await main.getByText("No supply invoices match these filters.").waitFor();
  const supplied = {
    supplyDate: day(Date.now()),
    created: new Date().toISOString(),
  };
  const selection = [samplePrint("sample", 5000, "print-line")];
  await job(db, "confirmed", selection, {
    ...supplied,
    reference: "2600000511",
    estimates,
    actuals: estimates,
  });
  await admin.reload();
  await main.getByRole("combobox", { name: "Product" }).selectOption("sample");
  await click("Apply");
  await admin.waitForURL((url) => url.searchParams.get("product") === "sample");
  assert.match(await main.innerText(), /60%/);
  assert.match(await main.innerText(), /30\.00/);
  await capture("filtered");
  await admin.goto(route);
  await materials.click();
  await print.locator("summary").click();
  await print.getByLabel("Quantity").fill("6");
  await click("Save usage");
  await print.getByText("Saved", { exact: true }).waitFor();
  await admin.reload();
  await materials.click();
  await print.locator("summary").click();
  assert.equal(await print.getByLabel("Quantity").inputValue(), "6");
  assert.equal(
    (await actuals()).find((r) => r.itemId === "print-line").cents,
    2400,
  );
  assert.equal(
    (await actuals()).find((r) => r.itemId === "panel-line").cents,
    0,
  );
  await capture("usage-corrected", 390);
  await print.getByLabel("Quantity").fill("0.6");
  await print.getByRole("button", { name: "Save usage" }).click();
  await print.getByText("Saved", { exact: true }).waitFor();
  assert.equal(
    (await actuals()).find((r) => r.itemId === "print-line").cents,
    240,
  );
  await panel.locator("summary").click();
  for (const [name, value] of [
    ["Material", estimates[0].entries[0].name],
    ["Unit", estimates[0].entries[0].unit],
    ["Quantity", "0.4"],
    ["€ per unit", "4"],
  ])
    await panel.getByLabel(name, { exact: true }).fill(value);
  await panel.getByRole("button", { name: "Save usage" }).click();
  await panel.getByText("Saved", { exact: true }).waitFor();
  await admin.reload();
  await materials.click();
  for (const [section, value] of [
    [print, "0.6"],
    [panel, "0.4"],
  ]) {
    await section.locator("summary").click();
    assert.equal(await section.getByLabel("Quantity").inputValue(), value);
  }
  const split = await actuals();
  assert.equal(
    split.reduce((sum, line) => sum + line.cents, 0),
    400,
  );
  assert.equal(split.find((r) => r.itemId === "print-line").cents, 240);
  assert.equal(split.find((r) => r.itemId === "panel-line").cents, 160);
  await capture("usage-shares", 390);
  await capture("usage-shares", 1280);
  await job(db, "legacy", selection, { ...supplied, reference: "2600000512" });
  await admin.goto("/en/orders/legacy");
  await materials.click();
  await main
    .getByText("This product has no materials set, so no usage is recorded.")
    .waitFor();
  assert.equal(await print.getByLabel("Quantity").inputValue(), "");
  await admin.goto("/en/margin");
  assert.match(await main.innerText(), /before estimates/);
  await capture("incomplete");
  const orders = main.locator('a[href$="#materials"]');
  assert.equal(await orders.count(), 2);
  const totals = await main.locator("dl").first().innerText();
  await main.getByRole("link", { name: "Orders missing actual costs" }).click();
  await admin.waitForURL((url) => url.searchParams.get("missing") === "1");
  assert.equal(await orders.count(), 1);
  assert.equal(await main.locator("dl").first().innerText(), totals);
  await capture("missing-costs");
  await orders.first().click();
  await admin.waitForURL("**/en/orders/legacy#materials");
  await main.locator("#materials").waitFor();
  await admin.goto("/sk/marza");
  await capture("incomplete-sk", 390);
  await main.getByRole("link", { name: "Chýbajúce skutočné náklady" }).click();
  await admin.waitForURL((url) => url.searchParams.get("missing") === "1");
  await capture("missing-costs-sk", 390);
  assert.equal(
    await orders.first().getAttribute("href"),
    "/sk/objednavky/legacy#materials",
  );
  await main.getByRole("link", { name: "Všetky objednávky" }).click();
  await admin.waitForURL((url) => !url.searchParams.has("missing"));
  assert.equal(await orders.count(), 2);
  for (const path of [route, "/en/margin", "/sk/marza"])
    assert.equal(
      (await customer.request.get(path, { maxRedirects: 0 })).status(),
      307,
    );
  const receipt = await customer.request.get("/en/receipt/" + order.id);
  assert.doesNotMatch(await receipt.text(), privacy);
  assert.doesNotMatch(JSON.stringify(mail), privacy);
  assert.deepEqual(errors, []);
});

test("review opens a gap beyond the first page without turning free text into a rule", async (t) => {
  const { db, admin, errors } = await purchase(t);
  const main = admin.locator("main");
  const options = Array.from({ length: 13 }, (_, i) => ({
    dimensions: [100 + i, 150],
  }));
  const configuration = [
    {
      type: "textarea",
      id: "note",
      name: { sk: "Poznámka", en: "Note" },
      required: true,
    },
    {
      type: "radio-card",
      id: "finish",
      name: { sk: "Povrch", en: "Finish" },
      options: [
        {
          id: "matte",
          name: { sk: "Matný", en: "Matte" },
          price: { type: "fixed", cost: 0, margin: 0 },
        },
      ],
    },
  ];
  const rules = options.map(({ dimensions }, i) => ({
    name: "Matte",
    unit: "sheets",
    quantity: 1,
    unitCost: 1,
    dimensions,
    choices: i === 12 ? [{ id: "finish", value: "matte" }] : [],
  }));
  await db
    .prepare(
      "UPDATE product SET size=?,configuration=?,pricing=?,materialRules=? WHERE id='sample'",
    )
    .bind(
      JSON.stringify({ options }),
      JSON.stringify(configuration),
      JSON.stringify({ formula: "materialCost + files.totalPieces" }),
      JSON.stringify(rules),
    )
    .run();
  await admin.setViewportSize({ width: 390, height: 900 });
  await admin.goto("/en/products/sample");
  await main.getByRole("button", { name: /Review costs/ }).click();
  assert.equal(await main.locator("tbody tr").count(), 1);
  await main
    .getByRole("button", {
      name: "Add material for 112 × 150 mm · No selection",
    })
    .click();
  for (const [label, value] of [
    ["Material", "Plain"],
    ["Unit", "sheets"],
    ["Per print", "1"],
    ["€ per unit", "0.25"],
  ]) {
    await main.getByLabel(label, { exact: true }).last().fill(value);
  }
  await main.getByText("25–26 / 26").waitFor();
  assert.match(
    await main.locator("tbody tr").last().innerText(),
    /0\.25.*1\.25/,
  );
  await main.getByRole("button", { name: "Save", exact: true }).click();
  await main.getByText("Saved", { exact: true }).waitFor();
  const saved = JSON.parse(
    await db
      .prepare("SELECT materialRules FROM product WHERE id='sample'")
      .first("materialRules"),
  );
  assert.deepEqual(saved.at(-1).choices, [{ id: "finish", value: "" }]);
  assert.deepEqual(saved.at(-1).dimensions, [112, 150]);
  await admin.reload();
  assert.equal(
    await main.getByRole("button", { name: /Review costs/ }).count(),
    0,
  );
  assert.deepEqual(errors, []);
});

test("staff compare supplied products, see credits and open recorded waste independently", async (t) => {
  const { db, admin, customer, shot, errors } = await purchase(
    t,
    process.env.MARGIN_SHOTS,
    { locale: "sk-SK" },
  );
  const main = admin.locator("main");
  const path = (lang) =>
    (lang === "sk" ? "/sk/marza" : "/en/margin") +
    "?from=2026-03-01&to=2026-03-31";
  const jobs = main.locator('a[href$="#materials"]');
  const total = main.locator("dl").first();
  const first = await job(
    db,
    "first",
    [
      { ...samplePrint("print", 5000), beforeReward: 5500 },
      samplePrint("fine", 2500),
    ],
    {
      supplyDate: "2026-03-23",
      reference: "2600000512",
      estimates: [cost("print", 1800), cost("fine", 850)],
      actuals: [cost("print", 2000), cost("fine", 800)],
      deliveryFee: 300,
      paymentFee: 100,
    },
  );
  await credit(db, first, 7250, first, {
    version: 1,
    products: [{ itemId: "fine", productId: "fine", cents: 500 }],
    deliveryCents: 100,
    paymentCents: 50,
  });
  await job(db, "second", [samplePrint("fine", 3000)], {
    supplyDate: "2026-03-12",
    reference: "2600000509",
    estimates: [cost("fine", 950)],
    actuals: [cost("fine", 1100)],
  });
  await job(db, "waste", [samplePrint("print", 700)], {
    reference: "2600000508",
    cancelledAt: Date.parse("2026-03-11T09:00:00Z"),
    actuals: [cost("print", 350)],
  });
  await job(db, "not-supplied", [samplePrint("print", 700)], {
    reference: "2600000507",
    paid: true,
    advance: true,
    actuals: [cost("print", 870)],
  });
  for (const lang of ["en", "sk"]) {
    const sk = lang === "sk";
    const url = path(lang);
    assert.equal(
      (await customer.request.get(url, { maxRedirects: 0 })).status(),
      307,
    );
    await admin.goto(url);
    assert.equal(await jobs.count(), 2);
    if (sk) {
      assert.equal(await admin.evaluate(() => navigator.language), "sk-SK");
      assert.match(
        await main.locator("time").first().innerText(),
        /23\.\s*3\.\s*2026/,
      );
      assert.equal(
        await main.locator("input[name=from]").inputValue(),
        "2026-03-01",
      );
      assert.equal(
        await main.locator("input[name=to]").inputValue(),
        "2026-03-31",
      );
    }
    assert.match(await total.innerText(), /100[.,]00/);
    assert.match(await total.innerText(), /61[.,]00/);
    assert.match(await total.innerText(), /61\s*%/);
    assert.match(await main.innerText(), /3[.,]50/);
    assert.match(await main.innerText(), /(?:Credit|Oprava).*5[.,]00/);
    assert.doesNotMatch(await main.innerText(), /(?:Credit|Oprava).*6[.,]50/);
    assert.doesNotMatch(
      await main.innerText(),
      /2600000507|2600000508|8[.,]70/,
    );
    await shot(admin, lang + "-sales", 1280);
    await shot(admin, lang + "-sales", 390);
    await admin.emulateMedia({ colorScheme: "dark" });
    await shot(admin, lang + "-dark", 320);
    await admin.emulateMedia({ colorScheme: "light" });
    await main.locator('a[href*="waste=1"]').click();
    await main
      .getByRole("heading", {
        name: sk ? "Zrušené objednávky" : "Cancelled orders",
      })
      .waitFor();
    assert.equal(await jobs.count(), 1);
    assert.match(await jobs.first().innerText(), /2600000508/);
    assert.match(await total.innerText(), /61[.,]00/);
    await shot(admin, lang + "-waste", sk ? 390 : 1280);
    await main
      .getByRole("link", { name: sk ? "Všetky objednávky" : "All orders" })
      .click();
    await admin.waitForURL((u) => !u.searchParams.has("waste"));
    await main.locator("select[name=product]").selectOption("print");
    await main.getByRole("button", { name: sk ? "Použiť" : "Apply" }).click();
    await admin.waitForURL((u) => u.searchParams.get("product") === "print");
    assert.match(await total.innerText(), /50[.,]00/);
    assert.match(await total.innerText(), /30[.,]00/);
    assert.match(await total.innerText(), /60\s*%/);
    await shot(admin, lang + "-print", sk ? 390 : 1280);
  }
  const old = await job(db, "unsplit", [samplePrint("print", 5000)], {
    supplyDate: "2026-03-24",
    reference: "2600000513",
    deliveryFee: 500,
    actuals: [cost("print", 1200)],
  });
  await credit(db, old, 5300);
  await admin.goto(path("en"));
  assert.match(await total.innerText(), /Unallocated/);
  assert.doesNotMatch(await total.innerText(), /%/);
  await shot(admin, "en-legacy", 1280);
  await admin.goto(path("sk"));
  await shot(admin, "sk-legacy", 390);
  assert.deepEqual(errors, []);
});

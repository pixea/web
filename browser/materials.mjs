import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import { startShop } from "./local.mjs";

test("private material prices, quote coverage, actual costs and margin", async (t) => {
  const { db, mf, origin, mail, close } = await startShop({ checkout: true });
  t.after(close);
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  t.after(() => browser.close());
  const errors = [];
  async function client(role) {
    const token = crypto.randomUUID();
    await db
      .prepare(
        "INSERT INTO user(id,email,emailVerified,role,phone) VALUES(?,?,?,?,?)",
      )
      .bind(
        role,
        role + "@example.invalid",
        Date.now(),
        role,
        "+421 900 000 000",
      )
      .run();
    await db
      .prepare("INSERT INTO session(sessionToken,userId,expires) VALUES(?,?,?)")
      .bind(token, role, Date.now() + 300000)
      .run();
    const page = await browser.newPage({
      baseURL: origin,
      viewport: { width: 1280, height: 940 },
    });
    await page
      .context()
      .addCookies([
        { url: origin, name: "authjs.session-token", value: token },
      ]);
    await page.route("**/*", (route) =>
      new URL(route.request().url()).origin === origin
        ? route.continue()
        : route.abort(),
    );
    page.setDefaultTimeout(18000);
    page.on("pageerror", (error) => errors.push(error.message));
    return page;
  }
  const admin = await client("admin");
  const customer = await client("customer");
  const main = admin.locator("main");
  const label = (name) => main.getByLabel(name, { exact: true });
  const click = (name) =>
    main.getByRole("button", { name, exact: true }).click();
  async function capture(name, width = 1280) {
    await admin.setViewportSize({ width, height: 900 });
    await admin.evaluate(async () => {
      window.scrollTo(0, 0);
      await document.fonts.ready;
    });
    assert.ok(
      await admin.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
      name,
    );
    if (process.env.MATERIAL_SHOTS)
      await admin.screenshot({
        path: process.env.MATERIAL_SHOTS + "/" + name + "-" + width + ".png",
        fullPage: true,
        animations: "disabled",
      });
  }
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
  await main.getByRole("radio", { name: "Materials" }).click();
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
  await click("Save");
  await main.getByText("Saved", { exact: true }).waitFor();
  await capture("coverage");
  const saved = await lookup();
  const rule = JSON.parse(saved.materialRules)[0];
  assert.deepEqual(rule.choices, [{ id: "finish", value: "matte" }]);
  assert.deepEqual(rule.dimensions, [100, 150]);
  await admin.goto("/sk/produkty/sample");
  await main.getByRole("radio", { name: "Materiály" }).click();
  await label("Výtlačky").fill("5");
  await capture("coverage-sk", 390);
  await admin.setViewportSize({ width: 1280, height: 940 });
  const privacy =
    /Cotton 025|materialCost|unitCost\\?":\d|materialRules|materialEstimates|materialActuals|Binding wire/;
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
  const place = shop.getByRole("button", { name: "Place order" });
  await shop.locator('select[name="point"]').selectOption("Z001");
  await review.click();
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
    .locator("details")
    .filter({ has: admin.getByText("Actual usage", { exact: true }) });
  const print = usage.first();
  const panel = usage.last();
  await print.locator("summary").click();
  assert.equal(await print.getByLabel("€ per unit").inputValue(), "4");
  await click("Confirm estimate");
  await print.getByText("Saved", { exact: true }).waitFor();
  assert.deepEqual(await actuals(), estimates);
  await main
    .getByText(/Incomplete \(1\/2\)/)
    .first()
    .waitFor();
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
  await capture("usage-partial");
  await click("Save usage");
  await panel.getByText("Saved", { exact: true }).waitFor();
  await admin.goto("/sk/objednavky");
  await capture("queue-sk", 390);
  await admin.goto("/en/orders");
  await capture("queue");
  await main.getByRole("link", { name: "Margin after materials" }).click();
  await main.getByRole("combobox", { name: "Product" }).selectOption("sample");
  await click("Apply");
  await admin.waitForURL((url) => url.searchParams.get("product") === "sample");
  assert.match(await main.innerText(), /60%/);
  assert.match(await main.innerText(), /30\.00/);
  await capture("filtered");
  await admin.goto(route);
  await print.locator("summary").click();
  await print.getByLabel("Quantity").fill("6");
  await click("Save usage");
  await print.getByText("Saved", { exact: true }).waitFor();
  await admin.reload();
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
  await db
    .prepare(
      `INSERT INTO "order" (id,reference,email,total,snapshot)
    SELECT 'legacy','1234567890',email,total,snapshot FROM "order" WHERE id=?`,
    )
    .bind(order.id)
    .run();
  await admin.goto("/en/orders/legacy");
  await print.locator("summary").click();
  assert.equal(await print.getByLabel("Quantity").inputValue(), "");
  await admin.goto("/en/margin");
  assert.match(await main.innerText(), /before estimates/);
  await capture("incomplete");
  await admin.goto("/sk/marza");
  await capture("incomplete-sk", 390);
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

import { assignRole } from "./role-fixture.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { startShop } from "./local.mjs";
import { purchase } from "./purchase.mjs";
import { importBooked } from "../src/shop/transfers.ts";

test("only staff can inspect and resolve an unmatched movement without collecting a payment", async (t) => {
  const { db, origin, close, mail } = await startShop();
  t.after(close);
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  t.after(() => browser.close());
  await importBooked(db, {
    source: "sample",
    cursor: "one",
    after: "",
    movements: [
      {
        id: "1740",
        reference: null,
        cents: 1500,
        currency: "EUR",
        booked: "2026-01-03T11:00:00Z",
      },
    ],
  });
  const context = await browser.newContext({
    baseURL: origin,
    viewport: { width: 1280, height: 840 },
  });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  await context.route("**/*", (route) =>
    new URL(route.request().url()).origin === origin
      ? route.continue()
      : route.abort(),
  );
  await page.goto("/en/orders/transfers?id=sample:1740");
  assert.doesNotMatch(await page.locator("main").innerText(), /1740/);
  const token = crypto.randomUUID();
  await db
    .prepare(
      "INSERT INTO user(id,email,emailVerified) VALUES('staff','staff@example.invalid',?)",
    )
    .bind(Date.now())
    .run();
  await assignRole(db, "staff", "admin");
  await db
    .prepare(
      "INSERT INTO session(sessionToken,userId,expires) VALUES(?,'staff',?)",
    )
    .bind(token, Date.now() + 300000)
    .run();
  await page
    .context()
    .addCookies([{ name: "authjs.session-token", value: token, url: origin }]);
  await page.goto("/en/orders/attention");
  const link = page.locator('main a[href*="transfers"]');
  await link.waitFor();
  if (process.env.BANK_SHOTS)
    await page.screenshot({
      path: process.env.BANK_SHOTS + "/queue.png",
      animations: "disabled",
      fullPage: true,
    });
  await link.click();
  const decision = page.locator("textarea");
  await decision.waitFor();
  if (process.env.BANK_SHOTS)
    await page.screenshot({
      path: process.env.BANK_SHOTS + "/review-1280.png",
      animations: "disabled",
      fullPage: true,
    });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/sk/objednavky/prevody?id=sample:1740");
  await decision.fill("Odovzdané na kontrolu účtovníčke.");
  if (process.env.BANK_SHOTS)
    await page.screenshot({
      path: process.env.BANK_SHOTS + "/review.png",
      animations: "disabled",
      fullPage: true,
    });
  const older = await page.context().newPage();
  await older.goto("/en/orders/transfers?id=sample:1740");
  await older.getByRole("button", { name: "Close review" }).click();
  await older.locator("textarea").fill("Stale decision");
  await page.getByRole("button", { name: "Uložiť poznámku" }).click();
  const note = page
    .locator("main li")
    .getByText("Odovzdané na kontrolu účtovníčke.");
  await note.waitFor();
  await older.getByRole("button", { name: "Confirm closure" }).click();
  await older
    .locator(".toast-viewport li")
    .filter({ hasText: "Check the latest note." })
    .waitFor();
  await older.close();
  assert.equal(
    await db.prepare("SELECT reviewed FROM bankMovement").first("reviewed"),
    null,
  );
  await page.goto("/en/orders/attention");
  await link.click();
  await note.waitFor();
  await page.setViewportSize({ width: 1280, height: 840 });
  if (process.env.BANK_SHOTS)
    await page.screenshot({
      path: process.env.BANK_SHOTS + "/note-1280.png",
      fullPage: true,
      animations: "disabled",
    });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/sk/objednavky/prevody?id=sample:1740");
  await page.getByRole("button", { name: "Uzavrieť kontrolu" }).click();
  await decision.fill(
    "Účtovníčka potvrdila, že platba nepatrí k objednávke Pixea.",
  );
  if (process.env.BANK_SHOTS)
    await page.screenshot({
      path: process.env.BANK_SHOTS + "/close.png",
      fullPage: true,
      animations: "disabled",
    });
  await page.getByRole("button", { name: "Potvrdiť uzavretie" }).click();
  await page.locator("main [role=status]").waitFor();
  await note.waitFor();
  if (process.env.BANK_SHOTS)
    await page.screenshot({
      path: process.env.BANK_SHOTS + "/closed.png",
      fullPage: true,
      animations: "disabled",
    });
  const decisions = JSON.parse(
    await db.prepare("SELECT decision FROM bankMovement").first("decision"),
  );
  assert.deepEqual(
    decisions.entries.map((x) => [x.kind, x.actor]),
    [
      ["note", "staff"],
      ["close", "staff"],
    ],
  );
  await page.goto("/en/orders/attention");
  assert.equal(await link.count(), 0);
  assert.equal(
    await db.prepare("SELECT reviewer FROM bankMovement").first("reviewer"),
    "staff",
  );
  assert.equal(
    await db
      .prepare("SELECT invoiceEvent FROM bankMovement")
      .first("invoiceEvent"),
    null,
  );
  assert.equal(mail.length, 0);
});

test("two private receipts reconcile one booked transfer after reconnect and suppress cancelled requests", async (t) => {
  const { db, customer, admin, mail, origin, errors } = await purchase(t);
  const statement = {
    source: "sample",
    cursor: "1",
    after: "",
    movements: [
      {
        id: "BOOKED",
        reference: "74123",
        cents: 1250,
        currency: "EUR",
        booked: "2026-03-09T08:55:03Z",
      },
    ],
  };
  const item = {
    id: "prints",
    productId: "sample",
    size: { dimensions: [100, 150] },
    configuration: [],
    files: {
      items: [
        {
          id: "file",
          name: "Beach.jpg",
          s3Key: "test/beach",
          pieces: 5,
          size: 4,
          hasThumbnail: false,
        },
      ],
      pieces: 1,
    },
  };
  const snapshot = {
    total: 1250,
    deliveryFee: 250,
    paymentFee: 0,
    destination: "Z-BOX 01, Testovacia 1, Bratislava",
    checkout: {
      payment: "transfer",
      delivery: "zbox",
      phone: "+421 900 000 000",
    },
    bank: { name: "Test Print", iban: "SK5000000000000000000001" },
    lines: [
      {
        item,
        quantity: 5,
        perPhoto: true,
        cents: 1000,
        name: { en: "Photo print", sk: "Fotografia" },
        options: { en: [], sk: [] },
      },
    ],
  };
  for (const [id, reference] of [
    ["bank", "0000074123"],
    ["cancelled", "0000074124"],
  ]) {
    await db
      .prepare(
        `INSERT INTO "order"(id,reference,total,snapshot,email,userId,created) VALUES(?,?,1250,?,'customer@example.invalid','customer','2026-03-08T10:00:00Z')`,
      )
      .bind(id, reference, JSON.stringify(snapshot))
      .run();
  }
  await admin.goto("/en/receipt/bank");
  assert.doesNotMatch(await admin.locator("main").innerText(), /0000074123/);
  const ctx = customer.context();
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin });
  const second = await ctx.newPage();
  const tabs = [customer, second];
  const code = (page) => page.locator('main img[alt="PAY by square"]');
  await second.setViewportSize({ width: 390, height: 844 });
  await second.emulateMedia({ colorScheme: "dark" });
  await Promise.all([
    customer.goto("/en/receipt/bank"),
    second.goto("/sk/potvrdenie/bank"),
  ]);
  const shot = async (page, key) => {
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    if (process.env.CHECKOUT_SHOTS) {
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({
        path: process.env.CHECKOUT_SHOTS + "/" + key + ".png",
        animations: "disabled",
        fullPage: false,
      });
    }
  };
  for (const tab of tabs) await code(tab).waitFor();
  await shot(customer, "en-bank");
  await shot(second, "sk-bank-dark");
  for (const [button, expected] of [
    ["Suma", "12,50"],
    ["Príjemca", snapshot.bank.name],
    ["Variabilný symbol", "0000074123"],
  ]) {
    await second.getByRole("button", { name: "Kopírovať " + button }).click();
    await second.waitForFunction(
      async (value) => (await navigator.clipboard.readText()) === value,
      expected,
    );
  }
  await ctx.setOffline(true);
  assert.equal(await importBooked(db, statement), true);
  assert.equal(await importBooked(db, statement), false);
  assert.equal(
    await importBooked(db, { ...statement, after: "1", cursor: "2" }),
    true,
  );
  await ctx.setOffline(false);
  await Promise.all([
    customer.getByText("Payment received", { exact: false }).first().waitFor(),
    second
      .getByText(/Platba prijatá/)
      .first()
      .waitFor(),
  ]);
  for (const tab of tabs) {
    assert.equal(await code(tab).count(), 0);
    assert.match(await tab.locator("main").innerText(), /0000074123/);
  }
  await shot(second, "sk-bank-paid");
  assert.equal(
    await db
      .prepare("SELECT count(invoiceEvent) n FROM bankMovement")
      .first("n"),
    1,
  );
  assert.equal(
    await db
      .prepare('SELECT settledCents FROM "order" WHERE id=?')
      .bind("bank")
      .first("settledCents"),
    1250,
  );
  assert.equal(
    await db
      .prepare('SELECT status FROM "order" WHERE id=?')
      .bind("bank")
      .first("status"),
    "new",
  );
  await second.goto("/sk/potvrdenie/cancelled");
  await code(second).waitFor();
  await db
    .prepare('UPDATE "order" SET cancelledAt=? WHERE id=?')
    .bind(Date.now(), "cancelled")
    .run();
  await second.getByRole("button", { name: "Skontrolovať platbu" }).click();
  await second.getByRole("heading", { name: "Zrušená" }).waitFor();
  assert.equal(await code(second).count(), 0);
  assert.equal(
    await second.getByRole("button", { name: "Kopírovať IBAN" }).count(),
    0,
  );
  assert.equal(mail.length, 0);
  assert.deepEqual(errors, []);
});

test("staff confirm a missing payment reference and check the matching order before settlement", async (t) => {
  const { db, origin, close, mail } = await startShop({ matchedBank: true });
  t.after(close);
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  t.after(() => browser.close());
  const context = await browser.newContext({
    baseURL: origin,
    viewport: { width: 390, height: 844 },
    colorScheme: "light",
  });
  await context.route("**/*", (route) =>
    new URL(route.request().url()).origin === origin
      ? route.continue()
      : route.abort(),
  );
  await db
    .prepare(
      `INSERT INTO "order" (id,reference,snapshot,total,email,created) VALUES ('A','2600000035',?,1390,'julka@example.invalid','2026-01-03T11:00:00Z')`,
    )
    .bind(
      JSON.stringify({
        total: 1390,
        bank: { iban: "SK5983300000000000000001" },
        checkout: { payment: "transfer" },
      }),
    )
    .run();
  await db
    .prepare(
      "INSERT INTO bankMovement(id,source,booked,cents,currency,reason) VALUES('fio:1740','fio','2026-01-05T11:00:00Z',1390,'EUR','unknown')",
    )
    .run();
  await db
    .prepare(
      "INSERT INTO user(id,email,emailVerified) VALUES('staff','staff@example.invalid',?)",
    )
    .bind(Date.now())
    .run();
  await assignRole(db, "staff", "admin");
  const token = crypto.randomUUID();
  await db
    .prepare(
      "INSERT INTO session(sessionToken,userId,expires) VALUES(?,'staff',?)",
    )
    .bind(token, Date.now() + 300000)
    .run();
  await context.addCookies([
    { name: "authjs.session-token", value: token, url: origin },
  ]);
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const shot = async (name) => {
    await page.evaluate(() => document.fonts.ready);
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    if (process.env.BANK_SHOTS)
      await page.screenshot({
        path: process.env.BANK_SHOTS + "/" + name + ".png",
        animations: "disabled",
        fullPage: true,
      });
  };
  for (const sk of [true, false]) {
    await page.goto(
      (sk ? "/sk/objednavky/prevody" : "/en/orders/transfers") + "?id=fio:1740",
    );
    await page.locator("main summary").click();
    const field = page.locator("input[name=reference]");
    await field.fill("2600000034");
    await page.locator("main [role=alert]").waitFor();
    await field.fill("2600000035");
    const form = page.locator("main details");
    await form.getByText("julka@example.invalid").waitFor();
    assert.equal(await form.getByRole("checkbox").count(), 0);
    assert.equal(await form.locator("textarea").count(), 0);
    const submit = form.getByRole("button", {
      name: sk ? "Priradiť a označiť ako uhradenú" : "Link and mark as paid",
    });
    const optional = form.getByRole("textbox", {
      name: sk ? "Poznámka (nepovinné)" : "Note (optional)",
    });
    assert.equal(await optional.isEditable(), true);
    assert.equal(await optional.evaluate((el) => el.required), false);
    await optional.fill("Confirmed by phone");
    await optional.press("Enter");
    if (sk) {
      await field.fill("260000003");
      await field.fill("2600000035");
      assert.equal(await optional.inputValue(), "");
    }
    await field.press("Enter");
    assert.equal(await db.prepare('SELECT paid FROM "order"').first("paid"), 0);
    await shot(sk ? "sk-link" : "en-link");
    if (sk) {
      await page.emulateMedia({ colorScheme: "dark" });
      await page.setViewportSize({ width: 1280, height: 940 });
    } else {
      await submit.click();
      await page.locator("main [role=status]").waitFor();
      await page.getByText("Confirmed by phone", { exact: true }).waitFor();
      await shot("en-linked");
    }
  }
  assert.equal(await db.prepare('SELECT paid FROM "order"').first("paid"), 1);
  assert.equal(mail.length, 0);
});

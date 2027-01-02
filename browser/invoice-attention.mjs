import { assignRole } from "./role-fixture.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { startShop } from "./local.mjs";
import { issue } from "../src/shop/invoices/ledger.ts";
import { provider } from "../src/shop/verteco/client.ts";
import { checkDelivery } from "../src/shop/verteco/queue.ts";
import { importBooked } from "../src/shop/transfers.ts";
import { snapshot, now } from "../tests/accounting/structured.mjs";
import {
  insert,
  network,
  settings,
  env,
} from "../tests/accounting/verteco.mjs";

test("invoice review links, filters and resolution preserve other staff work", async (t) => {
  const today = Date.parse("2027-01-11T14:00:00Z");
  const mock = network();
  const client = provider(env, mock.fetch);
  const { db, origin, close, mail } = await startShop({
    invoices: true,
    checkout: true,
    corrections: true,
    verteco: { settings, now: today, fetch: mock.fetch },
  });
  t.after(close);
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  t.after(() => browser.close());
  const context = await browser.newContext({ baseURL: origin });
  await context.route("**/*", (route) =>
    new URL(route.request().url()).origin === origin
      ? route.continue()
      : route.abort(),
  );
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const order = structuredClone(snapshot);
  order.checkout.phone = "+421 900 000 000";
  order.destination = "Testovacia 2, Prešov";
  order.lines[0].item.files.items[0] = {
    pieces: 100,
    id: "photo",
    s3Key: "photo-key",
    name: "family.jpg",
    size: 500,
    hasThumbnail: false,
  };
  for (const id of ["2701000123", "2701000124", "2701000125", "2701000126"])
    await insert(db, id, order);
  await db
    .prepare(
      `UPDATE "order" SET photoExpires=1,status=CASE id WHEN '2701000123' THEN 'new' ELSE 'prepared' END`,
    )
    .run();
  const post = async (id, at = now) => {
    const invoice = await issue(
      db,
      id,
      { kind: "advance" },
      "staff",
      at,
      0,
      client,
      () => at,
    );
    // Unsent emails need attention too. Here they all went out.
    await db.prepare("UPDATE outbox SET sent=created WHERE sent IS NULL").run();
    return invoice;
  };
  mock.mode = "invalid";
  await assert.rejects(post("2701000123"));
  mock.mode = "normal";
  const issued = await post("2701000124");
  const sent = mock.accepted.get("document-" + issued.id);
  sent.fsReport = {
    state: "reported",
    reportedAt: new Date(now).toISOString(),
  };
  await checkDelivery(db, client, issued.orderId, issued.id, now + 60000);
  mock.mode = "refuse";
  const failed = await post("2701000125");
  await db
    .prepare(
      `INSERT INTO orderCorrection(id,orderId,version,flags,submittedAt) VALUES ('edit','2701000126',1,'[]','2027-01-11T12:00:00Z')`,
    )
    .run();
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
        booked: "2027-01-11T10:00:00Z",
      },
    ],
  });

  for (const role of ["guest", "customer", "admin"]) {
    if (role !== "guest") {
      const token = crypto.randomUUID();
      await db
        .prepare("INSERT INTO user(id,email,emailVerified) VALUES(?,?,?)")
        .bind(role, role + "@example.invalid", today)
        .run();
      await assignRole(db, role, role);
      await db
        .prepare(
          "INSERT INTO session(sessionToken,userId,expires) VALUES(?,?,?)",
        )
        .bind(token, role, Math.max(Date.now(), today) + 86400000)
        .run();
      await context.addCookies([
        { name: "authjs.session-token", value: token, url: origin },
      ]);
    }
    const html = await (await page.request.get("/en/orders/attention")).text();
    assert.equal(html.includes(issued.number), role === "admin");
    assert.equal(html.includes("2701000123"), role === "admin");
    for (const text of [
      "billing@example.invalid",
      "<cbc:",
      "private test error",
      "photo-key",
      "0245:0000000000",
    ])
      assert.ok(!html.includes(text), text);
  }
  async function shot(name) {
    await page.evaluate(() => document.fonts.ready);
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    const shots = process.env.INVOICE_ATTENTION_SHOTS;
    if (shots) {
      mkdirSync(shots, { recursive: true });
      await page.screenshot({
        path: shots + "/" + name + ".png",
        fullPage: true,
        animations: "disabled",
      });
    }
  }
  const list = page.locator("main li.card");
  const sentCount = mock.calls.length;
  for (const [href, width, scheme] of [
    ["/en/orders/attention", 1280, "light"],
    ["/sk/objednavky/pozornost", 390, "light"],
    ["/sk/objednavky/pozornost", 320, "dark"],
  ]) {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto(href);
    if (scheme === "dark") await page.locator("html.dark").waitFor();
    await page.locator("main details summary").last().click();
    const body = await page.locator("main").innerText();
    assert.match(body, /Peppol (and|a) C5( receipts)?\s+6 h/);
    assert.match(body, /€15\.00|15,00\s+€/);
    assert.doesNotMatch(body, /Nepriradený prevod|Unmatched transfer/);
    assert.ok(
      await list
        .locator("time")
        .evaluateAll((nodes) => nodes.every((el) => el.offsetHeight <= 24)),
    );
    assert.equal(await list.count(), 5);
    assert.equal(await list.first().locator("time").count(), 2);
    assert.equal(await list.locator('a[href$="#documents"]').count(), 1);
    assert.equal(
      await list.locator('a[href$="#invoice-' + failed.id + '"]').count(),
      1,
    );
    assert.equal(
      await list.locator('a[href$="#report-' + issued.id + '"]').count(),
      1,
    );
    await shot("attention-" + width);
    await page.locator("select[name=reason]").selectOption("taxReport");
    await page.locator("select[name=hours]").selectOption("6");
    await page.locator("main button[type=submit]").click();
    await page.waitForURL((u) => u.searchParams.get("hours") === "6");
    assert.equal(await list.count(), 1);
    assert.match(await list.innerText(), /C5/);
    if (width === 390) await shot("tax-filter");
    await list.locator("a").click();
    await page.waitForURL((u) => u.hash === "#report-" + issued.id);
    await page.locator("#report-" + issued.id).waitFor();
  }
  assert.equal(mock.calls.length, sentCount);
  mock.mode = "normal";
  await post("2701000123", today);
  sent.fsReport = { state: "reported", outcome: "accepted" };
  await checkDelivery(db, client, issued.orderId, issued.id, today);
  await page.goto("/en/orders/attention");
  assert.equal(await list.count(), 4);
  assert.equal(await list.first().locator("time").count(), 1);
  assert.match(await list.first().innerText(), /Past waiting limit/);
  const text = (await list.allInnerTexts()).join("\n");
  assert.match(text, /Ready for staff review/);
  assert.match(text, /Payment needs review/);
  assert.doesNotMatch(text, /Invoice creation failed|Awaiting C5 response/);
  await db
    .prepare("ALTER TABLE invoiceFailure RENAME TO offline_failures")
    .run();
  await page.reload();
  await page.getByText(/Unavailable checks.*invoices/).waitFor();
  assert.equal(
    await list.locator('a[href$="#invoice-' + failed.id + '"]').count(),
    1,
  );
  assert.deepEqual(mail, []);
  assert.equal(
    await db.prepare('SELECT sum(settledCents) n FROM "order"').first("n"),
    4800,
  );
});

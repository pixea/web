import { assignRole } from "./role-fixture.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { businessCutoff } from "../src/shop/attention.ts";
import { startShop } from "./local.mjs";

test("staff action list separates missing checks and removes only resolved items", async (t) => {
  const { db, origin, close, mail } = await startShop();
  t.after(close);
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  t.after(() => browser.close());
  async function visit(role) {
    const client = await browser.newContext({ baseURL: origin });
    await client.route("**/*", (route) =>
      new URL(route.request().url()).origin === origin
        ? route.continue()
        : route.abort(),
    );
    if (role) {
      const session = crypto.randomUUID();
      await db
        .prepare("INSERT INTO user(id,email,emailVerified) VALUES(?,?,?)")
        .bind(role, role + "@example.invalid", Date.now())
        .run();
      await assignRole(db, role, role);
      await db
        .prepare(
          "INSERT INTO session(sessionToken,userId,expires) VALUES(?,?,?)",
        )
        .bind(session, role, Date.now() + 600000)
        .run();
      await client.addCookies([
        { name: "authjs.session-token", value: session, url: origin },
      ]);
    }
    return client.newPage();
  }
  const admin = await visit("admin");
  const guest = await visit();
  const customer = await visit("customer");
  const hoursAgo = (h) => new Date(businessCutoff(Date.now(), h)).toISOString();
  for (const [id, status, hours] of [
    ["A", "new", 75],
    ["B", "new", 0.5],
    ["C", "processed", 28],
    ["D", "delivery", 70],
    ["E", "delivered", 75],
  ]) {
    await db
      .prepare(
        `INSERT INTO "order" (id,reference,email,total,snapshot,status,created,updated)
      VALUES (?,?,'private@example.invalid',1200,'{"checkout":{"payment":"transfer"}}',?,?,?)`,
      )
      .bind(
        id,
        String(2601001234 + id.charCodeAt(0)),
        status,
        hoursAgo(hours),
        hoursAgo(hours),
      )
      .run();
  }
  await db
    .prepare(
      `WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM seq WHERE n<1500)
    INSERT INTO "order" (id,reference,status,email,total,snapshot)
    SELECT 'done-'||n, printf('%010d',n),'delivered','history@example.invalid',1800,'{}' FROM seq`,
    )
    .run();
  for (const [id, staff, tried, lease, sent] of [
    ["A", 0, 12, null, null],
    ["B", 1, 0.5, null, null],
    ["C", 0, 0, "live", null],
    ["D", 0, 3, "abandoned", null],
    ["E", 1, 72, null, "delivered"],
  ]) {
    await db
      .prepare(
        "INSERT INTO outbox(id,orderId,staff,status,revision,tried,lease,sent,payload) VALUES(?,?,?,'new',0,?,?,?,'PRIVATE_MAIL_BODY')",
      )
      .bind(crypto.randomUUID(), id, staff, hoursAgo(tried), lease, sent)
      .run();
  }
  await db
    .prepare(
      `INSERT INTO outbox(id,orderId,staff,status,revision,created,sent)
    VALUES('print','C',0,'processed',1,?,?),('note','C',0,'processed',2,?,?)`,
    )
    .bind(hoursAgo(28), hoursAgo(28), hoursAgo(1), hoursAgo(1))
    .run();
  await db
    .prepare(`UPDATE "order" SET paid=1, updated=? WHERE id IN ('C','A')`)
    .bind(hoursAgo(0))
    .run();
  async function shot(name) {
    await admin.evaluate(() => document.fonts.ready);
    assert.ok(
      await admin.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    if (process.env.STAFF_SHOTS)
      await admin.screenshot({
        path: process.env.STAFF_SHOTS + "/" + name + ".png",
        fullPage: true,
        animations: "disabled",
      });
  }
  for (const [queue, attention, width] of [
    ["/en/orders", "attention", 1280],
    ["/sk/objednavky", "pozornost", 390],
  ]) {
    const href = queue + "/" + attention;
    for (const user of [guest, customer]) {
      const html = await (await user.request.get(href)).text();
      for (const token of [
        "2601001299",
        "PRIVATE_MAIL_BODY",
        "private@example.invalid",
      ])
        assert.ok(!html.includes(token));
    }
    await admin.setViewportSize({ width, height: 900 });
    await admin.goto(queue);
    await shot("attention-queue-" + width);
    await admin
      .locator('nav a[href="' + href + '"]:visible')
      .first()
      .click();
    await admin.waitForURL(origin + href);
    const jobs = admin.locator("main li.card");
    assert.equal(await jobs.count(), 4);
    assert.equal(await jobs.first().locator("time").count(), 2);
    assert.deepEqual(
      await jobs
        .locator("a")
        .evaluateAll((nodes) => nodes.map((a) => a.pathname + a.hash)),
      ["A", "A#messages", "C", "D#messages", "B#messages"].map(
        (id) => queue + "/" + id,
      ),
    );
    assert.match(
      await admin.locator("main").innerText(),
      width === 390
        ? /Otvorené do 16:00, ešte|Zatvorené, otvárame .*o 8:00/
        : /Open until 16:00, .* left|Closed, opens .*at 0?8:00/,
    );
    await admin.locator("main details summary").last().click();
    const text = await admin.locator("main").innerText();
    assert.match(text, /Fio/);
    assert.match(text, /8:00.*16:00/);
    assert.match(text, /6 h/);
    assert.match(text, /24 h/);
    assert.match(text, width === 390 ? /okrem sviatkov/ : /Slovak holidays/);
    assert.match(text, /Verteco/);
    assert.ok(
      !text.includes("private@example.invalid") &&
        !text.includes("PRIVATE_MAIL_BODY"),
    );
    await shot("attention-" + width);
    if (width === 390) {
      await admin.setViewportSize({ width: 320, height: 780 });
      await admin.emulateMedia({ colorScheme: "dark" });
      await admin.locator("html.dark").waitFor();
      await shot("attention-dark-320");
      await admin.emulateMedia({ colorScheme: "light" });
      await admin.setViewportSize({ width, height: 900 });
    }
    await admin.locator("select[name=reason]").selectOption("customerMail");
    await admin.locator("select[name=hours]").selectOption("6");
    await admin.locator("main button[type=submit]").click();
    await admin.waitForURL((url) => url.searchParams.get("hours") === "6");
    assert.equal(await jobs.count(), 1);
    assert.equal(await jobs.locator("a").count(), 1);
    await shot("filtered-" + width);
  }
  await db
    .prepare("UPDATE outbox SET sent=? WHERE orderId='A'")
    .bind(hoursAgo(0))
    .run();
  await admin.goto("/en/orders/attention");
  assert.equal(
    await admin.locator('main li a[href="/en/orders/A"]').count(),
    1,
  );
  assert.equal(
    await admin.locator('main li a[href="/en/orders/C"]').count(),
    1,
  );
  await db.prepare("UPDATE outbox SET sent=?").bind(hoursAgo(0)).run();
  await db
    .prepare(`UPDATE "order" SET created=? WHERE id='A'`)
    .bind(hoursAgo(5.95))
    .run();
  await db
    .prepare("UPDATE outbox SET created=? WHERE id='print'")
    .bind(hoursAgo(23.95))
    .run();
  await admin.reload();
  await admin.getByText("No issues found by active checks.").waitFor();
  await db
    .prepare(`UPDATE "order" SET created=? WHERE id='A'`)
    .bind(hoursAgo(6))
    .run();
  await db
    .prepare("UPDATE outbox SET created=? WHERE id='print'")
    .bind(hoursAgo(24))
    .run();
  await admin.reload();
  assert.equal(await admin.locator("main li.card").count(), 2);
  await shot("elapsed-390");
  await db
    .prepare(`UPDATE "order" SET cancelledAt=? WHERE id='A'`)
    .bind(Date.now())
    .run();
  await db.prepare(`UPDATE "order" SET status='prepared' WHERE id='C'`).run();
  await admin.reload();
  await admin.getByText("No issues found by active checks.").waitFor();
  await db
    .prepare(`UPDATE "order" SET status='delivered' WHERE status!='delivered'`)
    .run();
  await admin.reload();
  await admin.getByText("No issues found by active checks.").waitFor();
  await shot("clear-390");
  await db.prepare("ALTER TABLE outbox RENAME TO offline_outbox").run();
  await admin.reload();
  await admin.getByText(/Unavailable checks.*email delivery/).waitFor();
  await shot("offline-390");
  assert.deepEqual(mail, []);
});

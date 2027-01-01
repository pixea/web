import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { startShop } from "./local.mjs";
import { assignRole } from "./role-fixture.mjs";

test("staff see which transfers to place, who still owes and send a reminder", async (t) => {
  const { db, origin, mail, close } = await startShop({
    checkout: true,
  });
  t.after(close);
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  t.after(() => browser.close());
  async function visit(role) {
    const context = await browser.newContext({
      baseURL: origin,
      viewport: { width: 1280, height: 900 },
      reducedMotion: "reduce",
      colorScheme: process.env.REVIEW_DARK ? "dark" : "light",
    });
    await context.route("**/*", (route) =>
      new URL(route.request().url()).origin === origin
        ? route.continue()
        : route.abort(),
    );
    await db
      .prepare("INSERT INTO user(id,email,emailVerified) VALUES(?,?,1)")
      .bind(role, role + "@example.invalid")
      .run();
    await assignRole(db, role, role);
    await db
      .prepare("INSERT INTO session(sessionToken,userId,expires) VALUES(?,?,?)")
      .bind(role, role, Date.now() + 1e7)
      .run();
    await context.addCookies([
      { name: "authjs.session-token", value: role, url: origin },
    ]);
    const page = await context.newPage();
    page.setDefaultTimeout(15_000);
    return page;
  }
  async function shot(page, name) {
    for (const width of [320, 390, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        name + " overflows at " + width,
      );
      if (process.env.REVIEW_SHOTS && width > 320) {
        await page.waitForTimeout(250);
        await page.screenshot({
          path: `${process.env.REVIEW_SHOTS}/${name}-${width}.png`,
          fullPage: true,
          animations: "disabled",
        });
      }
    }
  }

  const page = await visit("admin");
  const buyer = await visit("customer");
  const ago = (days) => new Date(Date.now() - days * 86_400_000).toISOString();
  const add = (n, total, payment, created, more = {}) =>
    db
      .prepare(
        `INSERT INTO "order"(id,reference,userId,email,total,status,paid,cancelledAt,snapshot,created)
        VALUES(?1,?1,'customer','customer@example.invalid',?2,?3,?4,?5,?6,?7)`,
      )
      .bind(
        "260000010" + n,
        total,
        more.status ?? "new",
        more.paid ?? 0,
        more.cancelled ?? null,
        JSON.stringify({
          locale: "sk",
          total,
          checkout: { payment, delivery: "personal", phone: "0900000000" },
          lines: [],
        }),
        created,
      )
      .run();
  await add(1, 1240, "transfer", ago(1));
  await add(2, 3450, "transfer", ago(9));
  await add(3, 4200, "collection", ago(2));
  await add(4, 9900, "transfer", ago(3), { paid: 1 });
  await add(5, 8800, "transfer", ago(3), { cancelled: Date.now() });
  const move = (id, cents, reason, orderId, days) =>
    db
      .prepare(
        "INSERT INTO bankMovement(id,source,booked,reference,cents,currency,orderId,reason) VALUES(?,'fio',?,NULL,?,'EUR',?,?)",
      )
      .bind("fio:" + id, ago(days), cents, orderId, reason)
      .run();
  await move(71, 1240, "unknown", null, 0);
  await move(72, 9900, "matched", "2600000104", 2);

  const main = page.locator("main");
  await page.goto("/sk/objednavky/platby");
  await main.getByText("bez variabilného symbolu").waitFor();
  assert.match(await main.locator("#assign").innerText(), /12,40/);
  const unpaid = main.locator("#unpaid");
  assert.equal(await unpaid.locator("li").count(), 3);
  assert.match(await unpaid.innerText(), /Spolu\s88,90/);
  assert.match(await unpaid.locator("li").first().innerText(), /0102[^]*Mešká/);
  // Cash on delivery is not something to remind about.
  assert.equal(await unpaid.getByRole("button").count(), 2);
  await shot(page, "payments");

  await unpaid.getByRole("button", { name: "Pripomenúť 2600000102" }).click();
  await page.getByRole("button", { name: "Poslať e-mail" }).click();
  await page
    .locator(".toast-viewport li", { hasText: /Pripomienka/ })
    .waitFor();
  await unpaid.getByText("pripomenuté").waitFor();
  assert.equal(await unpaid.getByRole("button").count(), 1);
  const sent = await db
    .prepare("SELECT orderId,subject,note FROM outbox WHERE id LIKE 'note-%'")
    .all();
  assert.equal(sent.results.length, 1);
  assert.equal(sent.results[0].orderId, "2600000102");
  assert.match(sent.results[0].note, /zatiaľ nedostali platbu/);
  assert.match(JSON.stringify(mail), /Čakáme na vašu platbu/);

  await main.getByRole("link", { name: "Vyriešiť" }).click();
  await page.waitForURL("**/objednavky/prevody?id=fio*");
  assert.equal(
    (await buyer.request.get("/sk/objednavky/platby")).status(),
    404,
  );
});

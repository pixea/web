import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import { unzipSync } from "fflate";
import { startShop } from "./local.mjs";

async function landscape(page, sunset) {
  return Buffer.from(
    await page.evaluate((warm) => {
      const canvas = document.createElement("canvas");
      canvas.width = 300;
      canvas.height = warm ? 160 : 200;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = warm ? "#ffcd89" : "#aed9ec";
      ctx.fillRect(0, 0, 300, 200);
      ctx.fillStyle = "#fff6d5";
      ctx.beginPath();
      ctx.arc(warm ? 220 : 80, 56, 30, 0, 2 * Math.PI);
      ctx.fill();
      for (let i = 0; i < 3; i++) {
        ctx.fillStyle = warm
          ? ["#cf7250", "#844850", "#412a40"][i]
          : ["#698998", "#386e7b", "#124f5d"][i];
        ctx.beginPath();
        ctx.moveTo(0, 200);
        for (let x = 0; x <= 300; x++)
          ctx.lineTo(x, 95 + i * 32 - 24 * Math.sin(x / 49 + i * 3));
        ctx.lineTo(300, 200);
        ctx.fill();
      }
      return canvas.toDataURL("image/jpeg").split(",")[1];
    }, sunset),
    "base64",
  );
}

test("private print queue, original downloads and independent payment records", async (t) => {
  const { db, mf, origin, close, mail } = await startShop({
    checkout: true,
  });
  t.after(close);
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  t.after(() => browser.close());
  async function client(role) {
    const context = await browser.newContext({
      baseURL: origin,
      viewport: { width: 1280, height: 900 },
    });
    await context.route("**/*", (route) =>
      new URL(route.request().url()).origin === origin
        ? route.continue()
        : route.abort(),
    );
    if (role) {
      const session = crypto.randomUUID();
      await db
        .prepare(
          "INSERT INTO user(id,email,emailVerified,name,role) VALUES(?,?,?,?,?)",
        )
        .bind(role, role + "@example.invalid", Date.now(), "Alex", role)
        .run();
      await db
        .prepare(
          "INSERT INTO session(sessionToken,userId,expires) VALUES(?,?,?)",
        )
        .bind(session, role, Date.now() + 300000)
        .run();
      await context.addCookies([
        { name: "authjs.session-token", value: session, url: origin },
      ]);
    }
    return context;
  }
  const admin = await client("admin");
  const guest = await client();
  const customer = await client("customer");
  const page = await admin.newPage();
  const photos = await mf.getR2Bucket("PHOTOS");
  const bytes = await Promise.all([
    landscape(page, false),
    landscape(page, true),
  ]);
  const files = [];
  for (const [index, data] of bytes.entries()) {
    const s3Key = "job/" + crypto.randomUUID();
    await photos.put("original/" + s3Key, data);
    await photos.put("thumbnail/" + s3Key, data);
    files.push({
      name: "Landscape.jpg",
      id: crypto.randomUUID(),
      s3Key,
      size: data.length,
      hasThumbnail: true,
      pieces: index + 2,
      metadata: { width: 300, height: index ? 160 : 200, type: "jpeg" },
      ...(index && { crop: { x: 25, y: 50 } }),
    });
  }
  const item = {
    id: "prints",
    productId: "sample",
    size: { dimensions: [100, 150] },
    configuration: [],
    files: { pieces: 1, items: files },
  };
  const lines = [
    {
      item: { ...item, comment: "Please pack prints separately." },
      name: { en: "Photo prints", sk: "Fotografie" },
      options: { en: ["Matte"], sk: ["Matný papier"] },
      perPhoto: true,
      quantity: 5,
      cents: 1000,
    },
    {
      item: { ...item, id: "set", files: { items: [files[0]], pieces: 2 } },
      name: { en: "Greeting cards", sk: "Pohľadnice" },
      options: { en: ["Glossy"], sk: ["Lesklý papier"] },
      perPhoto: false,
      quantity: 2,
      cents: 450,
    },
  ];
  const fixtures = [
    ["A", "new", "09", 0, "transfer"],
    ["B", "new", "10", 1, "transfer"],
    ["C", "new", "10", 0, "collection"],
    ["D", "processed", "08", 0, "collection"],
    ["E", "prepared", "07", 1, "transfer"],
    ["F", "delivery", "08", 1, "collection"],
  ];
  for (const [i, [id, status, hour, paid, payment]] of fixtures.entries()) {
    const email = "customer@example.invalid",
      phone = "+421 900 000 000";
    const snapshot = {
      locale: "sk",
      lines,
      checkout: { email, phone, payment, delivery: "courier" },
      destination: "Testovacia 1, 811 01 Bratislava, SK",
      deliveryFee: 350,
      paymentFee: 0,
      total: 1800,
    };
    await db
      .prepare(
        'INSERT INTO "order" (id,reference,status,email,phone,created,total,snapshot,paid) VALUES (?,?,?,?,?,?,?,?,?)',
      )
      .bind(
        id,
        String(2601001234 + i),
        status,
        email,
        phone,
        "2026-01-03T" + hour + ":00:00Z",
        1800,
        JSON.stringify(snapshot),
        paid,
      )
      .run();
  }
  await db
    .prepare(
      `WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM seq WHERE n<1500)
    INSERT INTO "order" (id,reference,status,email,total,snapshot)
    SELECT 'done-'||n, printf('%010d',n),'delivered','history@example.invalid',1800,'{"checkout":{"payment":"transfer"}}' FROM seq`,
    )
    .run();
  await db.prepare("UPDATE product SET name='{}', pricing='{}'").run();
  const url = "/api/staff/orders/A";
  for (const context of [guest, customer]) {
    for (const path of ["/en/orders", "/en/orders/A", "/sk/objednavky/A"])
      assert.equal(
        (await context.request.get(path, { maxRedirects: 0 })).status(),
        307,
      );
    for (const query of [
      "?archive=1",
      "?line=0&photo=0",
      "?line=0&photo=0&preview=1",
    ])
      assert.equal((await context.request.get(url + query)).status(), 404);
  }
  const capture = async (name) => {
    await page.mouse.move(2, 2);
    await page.evaluate(async () => {
      window.scrollTo(0, 0);
      await document.fonts.ready;
      await Promise.all(
        [...document.querySelectorAll("main img")].map((image) =>
          image.decode(),
        ),
      );
    });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    if (process.env.STAFF_SHOTS)
      await page.screenshot({
        path: process.env.STAFF_SHOTS + "/" + name + ".png",
        fullPage: true,
        animations: "disabled",
      });
  };
  for (const [route, width] of [
    ["/en/orders", 1280],
    ["/sk/objednavky", 390],
  ]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(route);
    const jobs = page.locator("main ol a");
    assert.deepEqual(
      await jobs.evaluateAll((nodes) => nodes.map((a) => a.pathname)),
      fixtures.map(([id]) => route + "/" + id),
    );
    await capture("queue-" + width);
    await jobs.first().click();
    await page.waitForURL(origin + route + "/A");
    assert.ok(await page.locator('a[href="tel:+421900000000"]').count());
    assert.match(await page.locator("main").innerText(), /100 × 150 mm/);
    assert.equal(
      await page
        .getByText("Please pack prints separately.", { exact: true })
        .count(),
      1,
    );
    if (process.env.PIXEA_REVIEW_EVIDENCE)
      await page.screenshot({
        path: "docs/ux/review/02/instructions/staff-" + width + ".png",
        animations: "disabled",
      });
    assert.match(await page.locator("main").innerText(), /Matte|Matný papier/);
    assert.match(await page.locator("main").innerText(), /18[.,]00/);
    await page.getByRole("button", { name: /1\.2 · Landscape/ }).press("Enter");
    const dialog = page.getByRole("dialog");
    await dialog.locator("img").evaluate((image) => image.decode());
    assert.equal(
      await dialog.locator("img").evaluate((image) => image.src),
      origin + url + "?line=0&photo=1",
    );
    assert.match(await dialog.innerText(), /15 px.*240 × 160 px/);
    assert.equal(await dialog.getByRole("button").count(), 1);
    if (process.env.STAFF_SHOTS) {
      await page.screenshot({
        path: process.env.STAFF_SHOTS + "/framing-" + width + ".png",
        animations: "disabled",
      });
    }
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    await page.locator("main details summary").first().click();
    await capture("review-" + width);
    if (width === 390) {
      await page.locator('a[href="#delivery"]').press("Enter");
      await page.waitForURL(/#delivery$/);
      await page.emulateMedia({ colorScheme: "dark" });
      await page.locator("html.dark").waitFor();
      await capture("review-dark-390");
      await page.emulateMedia({ colorScheme: "light" });
    }
  }
  await db
    .prepare(
      `
    WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM seq WHERE n<41)
    INSERT INTO "order" (id,reference,status,email,total,snapshot,created)
    SELECT printf('print-%02d',n),printf('2610%06d',n),'processed','studio@example.invalid',
      1800,'{"checkout":{"payment":"transfer"}}','2026-01-03T11:00:00Z' FROM seq
  `,
    )
    .run();
  for (const [route, width] of [
    ["/en/orders", 1280],
    ["/sk/objednavky", 390],
  ]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(route);
    const jobs = page.locator("main ol a");
    assert.equal(await jobs.count(), 40);
    await page.locator('main nav a[href$="?stage=processed"]').click();
    await page.waitForURL(
      (url) => url.searchParams.get("stage") === "processed",
    );
    assert.equal(await jobs.first().getAttribute("href"), route + "/D");
    assert.equal(await jobs.last().getAttribute("href"), route + "/print-39");
    await page
      .getByRole("link", {
        name: width === 390 ? "Ďalšie" : "Next",
        exact: true,
      })
      .click();
    await page.waitForURL(
      (url) =>
        url.searchParams.get("page") === "2" &&
        url.searchParams.get("stage") === "processed",
    );
    assert.deepEqual(
      await jobs.evaluateAll((links) => links.map((a) => a.pathname)),
      [route + "/print-40", route + "/print-41"],
    );
    await capture("stage-" + width);
    await page.locator('main nav a[href$="?stage=prepared"]').click();
    await page.waitForURL(
      (url) =>
        url.searchParams.get("stage") === "prepared" &&
        !url.searchParams.has("page"),
    );
    assert.equal(await jobs.count(), 1);
    assert.equal(await jobs.first().getAttribute("href"), route + "/E");
  }
  await page.goto("/en/orders?history=1");
  assert.equal(await page.locator("main ol a").count(), 40);
  await page.getByRole("link", { name: "Next", exact: true }).click();
  await page.waitForURL((url) => url.searchParams.get("page") === "2");
  assert.equal(await page.locator("main ol a").count(), 40);
  for (const invalid of [
    "line=0&photo=9",
    "line=0&photo=",
    "line=-1&photo=0",
    "line=00&photo=0",
    "photo=0",
    "line=1&photo=1",
  ]) {
    assert.equal((await admin.request.get(url + "?" + invalid)).status(), 404);
  }
  const original = await admin.request.get(url + "?line=0&photo=0");
  assert.deepEqual(await original.body(), bytes[0]);
  assert.equal(original.headers()["cache-control"], "private, no-store");
  const download = await admin.request.get(url + "?archive=1");
  assert.equal(download.status(), 200);
  assert.match(
    download.headers()["content-disposition"],
    /Pixea-2601001234.zip/,
  );
  const entries = unzipSync(await download.body());
  const manifest = new TextDecoder().decode(entries["Pixea.txt"]);
  assert.match(manifest, /1\/1-Landscape.jpg × 2/);
  assert.match(manifest, /1\/2-Landscape.jpg × 3/);
  assert.match(manifest, /Sets: 2/);
  assert.match(
    manifest,
    /Crop from left 15 px, top 0 px · print area 240 × 160 px/,
  );
  assert.match(manifest, /Matte/);
  assert.match(manifest, /Order comment\n> Please pack prints separately\./);
  const skEntries = unzipSync(
    await (await admin.request.get(url + "?archive=1&locale=sk")).body(),
  );
  assert.match(
    new TextDecoder().decode(skEntries["Pixea.txt"]),
    /Poznámka k objednávke\n> Please pack prints separately\./,
  );
  for (const [name, index] of [
    ["1/1", 0],
    ["1/2", 1],
    ["2/1", 0],
  ]) {
    assert.deepEqual(
      Buffer.from(entries[name + "-Landscape.jpg"]),
      bytes[index],
    );
  }

  const actions = JSON.parse(
    readFileSync(".next/server/server-reference-manifest.json", "utf8"),
  );
  const [id] = Object.entries(actions.node).find(
    ([, v]) => v.exportedName === "settleOrder",
  );
  const settle = async (context, method, cents = 1800) => {
    const response = await context.request.post("/en/orders/A", {
      headers: {
        "next-action": id,
        "content-type": "text/plain;charset=UTF-8",
        accept: "text/x-component",
        origin,
      },
      data: JSON.stringify(["A", method, cents]),
    });
    assert.equal(response.status(), 200);
    const body = await response.text();
    assert.match(body, /^\d+:(true|false)$/m);
    return /^\d+:true$/m.test(body);
  };
  const lookup = () =>
    db
      .prepare(
        'SELECT paid,settledBy,settledAt,settledCents,status FROM "order" WHERE id=?',
      )
      .bind("A")
      .first();
  assert.equal(await settle(customer, "transfer"), false);
  assert.equal(await settle(admin, "collection"), false);
  assert.equal(await settle(admin, "transfer", 999), false);
  assert.equal((await lookup()).paid, 0);
  assert.deepEqual(
    (
      await Promise.all([settle(admin, "transfer"), settle(admin, "transfer")])
    ).sort(),
    [false, true],
  );
  const paid = await lookup();
  assert.equal(paid.paid, 1);
  assert.equal(paid.settledBy, "admin");
  assert.ok(Date.parse(paid.settledAt));
  assert.equal(paid.settledCents, 1800);
  assert.equal(paid.status, "new");
  assert.equal(await settle(admin, "transfer"), false);
  assert.deepEqual(await lookup(), paid);

  await page.goto("/en/orders/C");
  await page.locator("main details summary").first().click();
  await page
    .getByRole("button", { name: /Confirm carrier collection/ })
    .click();
  await page.getByText(/Payment received/).waitFor();
  await capture("collected-390");
  // Only a new, unpaid order can be cancelled. Its photos get 14 more days.
  await db
    .prepare(
      `UPDATE "order" SET paid=0,settledBy=NULL,settledAt=NULL,settledCents=NULL,status='new' WHERE id='C'`,
    )
    .run();
  await page.goto("/en/orders/C");
  await page.getByText("Record cancellation").click();
  await capture("cancel-390");
  await page.getByRole("checkbox", { name: /I confirm cancellation/ }).check();
  await page
    .getByLabel("Message to customer (optional)")
    .last()
    .fill("Sorry, this paper is sold out.");
  await page.getByRole("button", { name: "Cancel and email customer" }).click();
  await page.getByText("Cancelled", { exact: true }).waitFor();
  const cancelled = await db
    .prepare(`SELECT cancelledAt,photoExpires FROM "order" WHERE id='C'`)
    .first();
  assert.equal(
    Math.round((cancelled.photoExpires - Date.now()) / 86400000),
    14,
  );
  assert.ok(cancelled.cancelledAt);
  assert.equal(mail.length, 1);
  const [notice] = mail;
  assert.equal(notice.to, "customer@example.invalid");
  assert.match(notice.subject, /cancelled|zrušená/);
  assert.match(notice.text, /this paper is sold out/);
  assert.match(notice.text, /reply to this email|odpovedzte na tento e-mail/);
  assert.doesNotMatch(
    notice.text + notice.html,
    /Photos available until|Fotografie dostupné do/,
  );
  // The page is out of date now, so a second press changes nothing.
  await page.reload();
  assert.equal(await page.getByText("Record cancellation").count(), 0);
  assert.equal(await page.getByLabel("Order status").count(), 0);
  await photos.delete("original/" + files[1].s3Key);
  assert.equal((await admin.request.get(url + "?archive=1")).status(), 409);
  await page.goto("/en/orders/A");
  await page.getByText("Original unavailable").waitFor();
  await capture("missing-390");
  for (const [route, width] of [
    ["/en/orders", 390],
    ["/sk/objednavky", 320],
  ]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(route + "/A");
    const unavailable = page.getByRole("alert").locator('a[href="#photo-0-1"]');
    assert.match(await unavailable.innerText(), /1\.2 · Landscape\.jpg/);
    await unavailable.press("Enter");
    await page.waitForURL(/#photo-0-1$/);
    const target = page.locator("li:target");
    assert.match(
      await target.innerText(),
      /Original unavailable|Originál nie je dostupný/,
    );
    assert.equal(await target.locator("a,img").count(), 0);
    assert.equal(await page.locator('main a[href*="archive=1"]').count(), 0);
    await capture("target-" + width);
  }

  const expired = Date.now() - 8 * 86400000;
  await db
    .prepare(
      `UPDATE "order" SET status='delivered',photoExpires=? WHERE id='A'`,
    )
    .bind(expired)
    .run();
  await db
    .prepare(
      `INSERT INTO retentionLog(key,since,state,reason) VALUES (?,?,'deleted','expired')`,
    )
    .bind("original/" + files[1].s3Key, Date.now())
    .run();
  await page.goto("/en/orders/A");
  await page.getByText("Photo access expired").waitFor();
  await page.getByText(/Files deleted · 1/).waitFor();
  assert.match(
    await page.locator("main").innerText(),
    /Crop from left 15 px, top 0 px · print area 240 × 160 px/,
  );
  assert.equal(
    await page.locator('main img, main a[href^="/api/staff/"]').count(),
    0,
  );
  for (const path of [
    "?archive=1",
    "?line=0&photo=0",
    "?line=0&photo=0&preview=1",
  ]) {
    assert.equal((await admin.request.get(url + path)).status(), 404);
  }
  await capture("expired-320");
});

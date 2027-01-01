import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import { unzipSync } from "fflate";
import { startShop } from "./local.mjs";
import { assignRole } from "./role-fixture.mjs";

test("staff print orders item by item, report spoiled prints and hand over to dispatch", async (t) => {
  const { db, mf, origin, close } = await startShop({
    checkout: true,
    corrections: true,
  });
  t.after(close);
  const bucket = await mf.getR2Bucket("PHOTOS");
  const photo = async (name, source, stored = true) => {
    const data = readFileSync("public/" + source);
    const s3Key = "job/" + name;
    if (stored) {
      await bucket.put("original/" + s3Key, data);
      await bucket.put("thumbnail/" + s3Key, data);
    }
    return {
      id: name,
      name,
      s3Key,
      size: data.length,
      hasThumbnail: true,
      pieces: 1,
      metadata: { width: 3000, height: 2000 },
    };
  };
  const family = await photo("family.jpg", "family.jpg");
  const flower = await photo("flower.jpg", "products/custom.jpg");
  const better = await photo("better.jpg", "products/photo.jpg");
  const lost = await photo("lost.jpg", "family.jpg", false);
  const line = (id, files, extra = {}) => ({
    item: {
      id,
      productId: "sample",
      size: { dimensions: extra.size ?? [100, 150] },
      configuration: [],
      comment: extra.comment,
      files: { pieces: 1, items: files },
    },
    name: extra.name ?? { en: "Photo prints", sk: "Fotografie" },
    options: { en: ["Glossy"], sk: ["Lesklý papier"] },
    perPhoto: !extra.set,
    quantity: extra.set ?? files.length,
    cents: 100,
  });
  const panel = { en: "Panels", sk: "Panely" };
  const recently = new Date(Date.now() - 60_000).toISOString();
  async function order(id, hour, lines, { paid = 1, updated = recently } = {}) {
    const snapshot = {
      locale: "sk",
      lines,
      checkout: {
        email: "buyer@example.invalid",
        recipient: "Jana Vzorová",
        phone: "+421 900 000 000",
        payment: "transfer",
        delivery: "courier",
      },
      destination: "Testovacia 1, 811 01 Bratislava, SK",
      deliveryFee: 350,
      paymentFee: 0,
      total: 450,
    };
    await db
      .prepare(
        `INSERT INTO "order"(id,reference,status,email,phone,created,updated,total,snapshot,paid,materialEstimates)
        VALUES(?,?,'processed',?,?,?,?,450,?,?,?)`,
      )
      .bind(
        id,
        "26010012" + hour,
        snapshot.checkout.email,
        snapshot.checkout.phone,
        `2026-01-03T${hour}:00:00Z`,
        updated,
        JSON.stringify(snapshot),
        paid,
        JSON.stringify([
          {
            itemId: lines[0].item.id,
            cents: 10,
            entries: [
              { name: "Lesklý papier", unit: "m", quantity: 1.5, unitCost: 1 },
            ],
          },
        ]),
      )
      .run();
    return snapshot;
  }
  await order(
    "first",
    "09",
    [
      line("prints", [family, flower], { comment: "Bez okraja." }),
      line("panels", [flower], { name: panel, size: [300, 300], set: 3 }),
    ],
    { updated: "2026-01-03T09:30:00Z" },
  );
  const corrected = await order("second", "10", [line("prints", [flower])]);
  await order("unpaid", "11", [line("prints", [family])], { paid: 0 });
  await order("broken", "12", [line("prints", [lost])]);
  corrected.lines[0].item.files.items = [better];
  await db
    .prepare(
      `INSERT INTO orderCorrection(id,orderId,version,flags,submittedAt,response)
      VALUES('c','second',1,'[]',?,?)`,
    )
    .bind(
      recently,
      JSON.stringify({ answers: ["Hotovo"], snapshot: corrected }),
    )
    .run();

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

  const buyer = await visit("customer");
  await buyer.goto("/sk/objednavky/vyroba");
  assert.match(buyer.url(), /\/sk\/auth/);
  assert.equal(
    (await buyer.request.get("/api/staff/print?job=first:prints")).status(),
    404,
  );

  const page = await visit("admin");
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  t.after(() => assert.deepEqual(errors, []));
  const main = page.locator("main");
  const button = (name, scope = main) =>
    scope.getByRole("button", { name, exact: true });
  const card = (reference, text = "") =>
    main
      .locator("li")
      .filter({ hasText: "#" + reference })
      .filter({ hasText: text });
  const status = (id) =>
    db
      .prepare('SELECT status FROM "order" WHERE id=?')
      .bind(id)
      .first("status");
  async function zip(click) {
    const [file] = await Promise.all([page.waitForEvent("download"), click()]);
    const files = unzipSync(new Uint8Array(readFileSync(await file.path())));
    return { name: file.suggestedFilename(), files: Object.keys(files) };
  }

  await page.goto("/sk/prehlad");
  await page
    .getByRole("navigation", { name: "Administrácia" })
    .getByRole("link", { name: /^Výroba\s*4$/ })
    .click();
  await page.waitForURL(origin + "/sk/objednavky/vyroba");
  await main.getByText("1 objednávka mešká").waitFor();
  await main.getByText("Zostáva 5 výtlačkov a 3 kusy").waitFor();
  await main.getByText("Čaká na prevod").first().waitFor();
  await main.getByText("Bez odhadu: 2 položky.").waitFor();
  await shot(page, "open");

  // Nothing starts while an original is missing.
  await button("Stiahnuť fotky a začať", card("2601001212")).click();
  await page
    .locator(".toast-message", {
      hasText: "Chýba originál fotky: #2601001212.",
    })
    .waitFor();
  assert.equal(
    await db.prepare("SELECT count(*) n FROM printJob").first("n"),
    0,
  );

  // The ZIP holds the corrected photo, not the accepted one.
  const second = card("2601001210");
  const first = await zip(() =>
    button("Stiahnuť fotky a začať", second).click(),
  );
  assert.equal(first.name, "Pixea-2601001210.zip");
  assert.deepEqual(first.files, ["Pixea.txt", "1/1-1x-better.jpg"]);
  await second.getByText("Tlačí sa").waitFor();

  // An unpaid order takes a deliberate click.
  await button("Začať aj bez platby", card("2601001211")).waitFor();

  // Finishing the only item hands the order over, and it can be undone.
  await button("Označiť hotové", second).click();
  await main.getByText(/je vytlačená a pripravená na odoslanie/).waitFor();
  assert.equal(await status("second"), "prepared");
  await button("Vrátiť späť").click();
  await second.getByText("Tlačí sa").waitFor();
  assert.equal(await status("second"), "processed");
  await button("Označiť hotové", second).click();
  await main.getByText(/je vytlačená a pripravená na odoslanie/).waitFor();

  // An order with two items moves on after both.
  const prints = card("2601001209", "Fotografie");
  const panels = card("2601001209", "Panely");
  const some = await zip(() =>
    button("Stiahnuť fotky a začať", panels).click(),
  );
  assert.deepEqual(some.files, ["Pixea.txt", "2-3x/1-flower.jpg"]);
  // Starting everything leaves out the order with the missing photo.
  const all = await zip(() => button("Stiahnuť a začať 2 položky").click());
  assert.deepEqual(all.files, [
    "Pixea.txt",
    "1/1-1x-family.jpg",
    "1/2-1x-flower.jpg",
  ]);
  await page
    .locator(".toast-message", { hasText: "Ostatné sa začali." })
    .waitFor();
  await button("Označiť hotové", panels).click();
  await main.getByText(/má hotovú ďalšiu položku/).waitFor();
  assert.equal(await status("first"), "processed");

  // A spoiled print keeps the finished order back.
  await button("Nahlásiť chybný", prints).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Čo je zlé").fill("Škrabanec");
  await dialog.getByRole("combobox").click();
  await page.getByRole("option", { name: "2. flower.jpg" }).click();
  await shot(page, "report");
  await button("Nahlásiť", dialog).click();
  await main.getByText("Vytlačiť znova · 1").waitFor();
  await main.getByText(/Škrabanec · flower\.jpg/).waitFor();
  await shot(page, "printing");
  const again = await zip(() =>
    main.getByRole("link", { name: "Stiahnuť fotku", exact: true }).click(),
  );
  assert.deepEqual(again.files, ["Pixea.txt", "1/2-1x-flower.jpg"]);
  await button("Označiť hotové", prints).click();
  await main.getByText("Na tlač · 2").waitFor();
  assert.equal(await status("first"), "processed");
  await button("Je vytlačené").click();
  await main.getByText("Vytlačiť znova · 1").waitFor({ state: "detached" });
  assert.equal(await status("first"), "prepared");

  await main.getByRole("link", { name: "Hotové dnes · 3" }).click();
  await main
    .getByText(/hotové o/)
    .first()
    .waitFor();
  await shot(page, "done");

  // Taken back in the order itself, it waits here for one click.
  await db
    .prepare(
      `UPDATE "order" SET status='processed',revision=revision+1 WHERE id='first'`,
    )
    .run();
  await page.goto("/en/orders/production?by=material");
  await main.getByText("Photo prints 10 × 15 cm · Glossy").waitFor();
  await button("Move to dispatch").click();
  await main
    .getByText("Printed, waiting to move on")
    .waitFor({ state: "detached" });
  assert.equal(await status("first"), "prepared");

  // The printed list leaves out the page around it.
  await page.emulateMedia({ media: "print" });
  await page.getByRole("table").waitFor();
  assert.equal(await button("Start without payment").isVisible(), false);
});

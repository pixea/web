import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import { startShop } from "./local.mjs";
import { assignRole } from "./role-fixture.mjs";

test("staff check photos, ask for corrections and approve orders in one place", async (t) => {
  const { db, mf, origin, close } = await startShop({
    checkout: true,
    corrections: true,
  });
  t.after(close);
  const bucket = await mf.getR2Bucket("PHOTOS");
  const sources = ["family.jpg", "products/custom.jpg", "products/photo.jpg"];
  const files = {};
  for (const [name, source, width, height] of [
    ["sharp.jpg", 0, 3000, 2000],
    ["small.jpg", 1, 372, 246],
    ["wide.jpg", 2, 4000, 2000],
    ["lost.jpg", 0, 3000, 2000],
  ]) {
    const data = readFileSync("public/" + sources[source]);
    const s3Key = "job/" + name;
    if (name !== "lost.jpg") {
      await bucket.put("original/" + s3Key, data);
      await bucket.put("thumbnail/" + s3Key, data);
    }
    files[name] = {
      id: name,
      name,
      s3Key,
      size: data.length,
      hasThumbnail: true,
      pieces: 1,
      metadata: { width, height },
    };
  }
  for (const [id, hour, names, comment] of [
    ["first", "09", ["sharp.jpg", "small.jpg", "wide.jpg"], "Please hurry."],
    ["second", "10", ["sharp.jpg"]],
    ["third", "11", ["lost.jpg", "sharp.jpg"]],
  ]) {
    const snapshot = {
      locale: "sk",
      lines: [
        {
          item: {
            id: "prints",
            productId: "sample",
            size: { dimensions: [100, 150] },
            configuration: [],
            comment,
            files: { pieces: 1, items: names.map((name) => files[name]) },
          },
          name: { en: "Photo prints", sk: "Fotografie" },
          options: { en: ["Glossy"], sk: ["Lesklý papier"] },
          perPhoto: true,
          quantity: names.length,
          cents: 100,
        },
      ],
      checkout: {
        email: "buyer@example.invalid",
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
        `INSERT INTO "order"(id,reference,status,email,phone,created,total,snapshot)
        VALUES(?,?,'new',?,?,?,450,?)`,
      )
      .bind(
        id,
        "26010012" + hour,
        snapshot.checkout.email,
        snapshot.checkout.phone,
        `2026-01-03T${hour}:00:00Z`,
        JSON.stringify(snapshot),
      )
      .run();
  }
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  t.after(() => browser.close());
  async function visit(role) {
    const context = await browser.newContext({
      baseURL: origin,
      viewport: { width: 1280, height: 900 },
      reducedMotion: "reduce",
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
    const wide = page.viewportSize().width === 1280;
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
    assert.ok(wide);
  }

  const buyer = await visit("customer");
  await buyer.goto("/sk/objednavky/kontrola");
  assert.match(buyer.url(), /\/sk\/auth/);

  const page = await visit("admin");
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  t.after(() => assert.deepEqual(errors, []));
  const main = page.locator("main");
  const button = (name) => main.getByRole("button", { name, exact: true });
  const heading = (name) => main.getByRole("heading", { name, exact: true });
  const order = (id) =>
    db
      .prepare('SELECT status,revision FROM "order" WHERE id=?')
      .bind(id)
      .first();

  await page.goto("/sk/prehlad");
  const panel = page.getByRole("navigation", { name: "Administrácia" });
  await panel.getByRole("link", { name: /^Kontrola\s*3$/ }).click();
  await page.waitForURL(origin + "/sk/objednavky/kontrola");

  // The oldest order opens at the first photo that needs a person.
  await main.getByText("Objednávka 1 z 3").waitFor();
  await heading("Fotka 2 z 3").waitFor();
  await main.getByText("62 PPI, môže byť neostrá").waitFor();
  await main.getByText("Please hurry.").waitFor();
  const approve = button("Schváliť a presunúť do výroby");
  assert.ok(await approve.isDisabled());
  await main.getByRole("img", { name: "small.jpg" }).waitFor();
  await shot(page, "soft");

  await page.keyboard.press("o");
  const note = main.getByLabel("Čo má zákazník upraviť?");
  assert.match(await note.inputValue(), /10 × 15 cm neostrá/);
  // Letters typed into the message are not shortcuts.
  await note.press("Control+End");
  await note.pressSequentially(" ao");
  await shot(page, "request");
  await button("Pridať do žiadosti").click();

  await heading("Fotka 3 z 3").waitFor();
  await main.getByText("Odreže sa 25 %").waitFor();
  await button("Ako sa vytlačí").click();
  const printed = main.getByRole("img", { name: "wide.jpg" });
  await printed.evaluate((image) => image.decode());
  await shot(page, "crop");
  await button("100 %").click();
  const scroll = main.getByRole("region", { name: "Fotka v plnej veľkosti" });
  await scroll.press("ArrowLeft");
  await heading("Fotka 3 z 3").waitFor();
  await button("Všetky · 3").click();
  await button("1. sharp.jpg").click();
  await heading("Fotka 1 z 3").waitFor();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await heading("Fotka 3 z 3").waitFor();
  await page.keyboard.press("a");
  const send = button("Poslať žiadosť zákazníkovi");
  await send.waitFor();

  // A reload keeps the decisions.
  await page.reload();
  await send.waitFor();
  await shot(page, "ready");
  await send.click();

  // Next in line. The one waiting for the customer has left the queue.
  await main.getByText(/čaká na opravu od zákazníka/).waitFor();
  await main.getByText("Objednávka 1 z 2").waitFor();
  const request = await db
    .prepare("SELECT orderId,version,flags FROM orderCorrection")
    .first();
  assert.equal(request.orderId, "first");
  const flags = JSON.parse(request.flags);
  assert.equal(flags.length, 1);
  assert.equal(flags[0].line, "prints");
  assert.equal(flags[0].photo, "small.jpg");
  assert.match(flags[0].note, / ao$/);
  assert.equal((await order("first")).status, "new");

  // Nothing to decide here, so one click is enough, and it can be undone.
  await main.getByText(/dosť na ostrý výtlačok/).waitFor();
  await approve.click();
  await main.getByText("je schválená.").waitFor();
  assert.equal((await order("second")).status, "processed");
  await panel.getByRole("link", { name: /^Kontrola\s*1$/ }).waitFor();
  await heading("Fotka 1 z 2").waitFor();
  await main.getByText("Originál chýba").waitFor();
  assert.equal(await button("Fotka je v poriadku").count(), 0);
  await shot(page, "missing");
  await button("Vrátiť späť").click();
  await main.getByText("Objednávka 1 z 2").waitFor();
  assert.equal((await order("second")).status, "new");
  await approve.click();
  await main.getByText("je schválená.").waitFor();

  // Somebody else handles the last one in the meantime.
  await db
    .prepare(
      `UPDATE "order" SET status='processed',revision=revision+1 WHERE id='third'`,
    )
    .run();
  await button("Požiadať o opravu").click();
  await button("Pridať do žiadosti").click();
  await page.goto("/sk/objednavky/kontrola");
  await main.getByText(/Všetko je skontrolované/).waitFor();
  await shot(page, "empty");

  // The corrected photos come back for another look.
  const row = await db
    .prepare(`SELECT snapshot FROM "order" WHERE id='first'`)
    .first("snapshot");
  const snapshot = JSON.parse(row);
  snapshot.lines[0].item.files.items[1] = {
    ...files["sharp.jpg"],
    id: "small.jpg",
    name: "better.jpg",
  };
  await db
    .prepare("UPDATE orderCorrection SET submittedAt=?,response=?")
    .bind(
      new Date().toISOString(),
      JSON.stringify({ answers: ["Hotovo"], snapshot }),
    )
    .run();
  await page.goto("/en/orders/first");
  await main.getByRole("link", { name: "Check photos" }).click();
  await main.getByText(/The customer sent corrections/).waitFor();
  await button("All · 3").click();
  await button("2. better.jpg").click();
  const better = main.getByRole("img", { name: "better.jpg" });
  await better.evaluate((image) => image.decode());
  await main.getByText(/enough for a sharp print/).waitFor();
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import { startShop } from "./local.mjs";
import { assignRole } from "./role-fixture.mjs";

test("staff pack orders step by step, hand them over and mark them delivered", async (t) => {
  const { db, mf, mail, origin, close } = await startShop({
    checkout: true,
  });
  t.after(close);
  const bucket = await mf.getR2Bucket("PHOTOS");
  const data = readFileSync("public/family.jpg");
  for (const prefix of ["original/", "thumbnail/"])
    await bucket.put(prefix + "job/family.jpg", data);
  const line = (id, en, sk, quantity) => ({
    item: {
      id,
      productId: "sample",
      size: { dimensions: [100, 150] },
      configuration: [],
      files: {
        pieces: 1,
        items: [
          {
            id: "family.jpg",
            name: "family.jpg",
            s3Key: "job/family.jpg",
            size: data.length,
            hasThumbnail: true,
            pieces: 1,
            metadata: { width: 3000, height: 2000 },
          },
        ],
      },
    },
    name: { en, sk },
    options: { en: ["Glossy"], sk: ["Lesklý papier"] },
    perPhoto: true,
    quantity,
    cents: 100,
  });
  async function order(id, hour, recipient, extra = {}) {
    const { status = "prepared", paid = 1, ...checkout } = extra;
    const snapshot = {
      locale: "sk",
      lines: [
        line("prints", "Photo prints", "Fotografie", 48),
        ...(id === "box" ? [line("panel", "Panel", "Panel", 1)] : []),
      ],
      checkout: {
        email: "buyer@example.invalid",
        recipient,
        phone: "+421 900 000 000",
        payment: "transfer",
        delivery: "courier",
        ...checkout,
      },
      destination: "Testovacia 1, 811 01 Bratislava, SK",
      deliveryFee: 350,
      paymentFee: 0,
      total: 1250,
    };
    await db
      .prepare(
        `INSERT INTO "order"(id,reference,status,email,phone,created,updated,total,snapshot,paid)
        VALUES(?,?,?,?,?,?,?,1250,?,?)`,
      )
      .bind(
        id,
        "26010012" + hour,
        status,
        snapshot.checkout.email,
        snapshot.checkout.phone,
        `2026-01-03T${hour}:00:00Z`,
        "2026-01-03T18:00:00Z",
        JSON.stringify(snapshot),
        paid,
      )
      .run();
  }
  await order("box", "09", "Jana Vzorová", { delivery: "zbox" });
  await order("courier", "10", "Tomáš Ukážka", {
    payment: "collection",
    paid: 0,
  });
  await order("pickup", "11", "Anna Skúšobná", { delivery: "personal" });
  await order("unpaid", "12", "Peter Príklad", { paid: 0 });
  await order("sent", "13", "Eva Testová", { status: "delivery" });
  await order("printing", "14", "Ján Novák", { status: "processed" });
  await db
    .prepare("INSERT INTO packetaDraft VALUES('box','created','Z1234567890',1)")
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
  await buyer.goto("/sk/objednavky/expedicia");
  assert.match(buyer.url(), /\/sk\/auth/);
  assert.equal(
    (await buyer.request.get("/api/staff/labels?order=box")).status(),
    404,
  );

  const page = await visit("admin");
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  t.after(() => assert.deepEqual(errors, []));
  const main = page.locator("main");
  const button = (name, scope = main) =>
    scope.getByRole("button", { name, exact: true });
  const packing = page.getByRole("region", { name: "Teraz balíte" });
  const lane = (name) =>
    main
      .locator("section.card")
      .filter({ has: page.getByRole("heading", { name, exact: true }) });
  const toPack = lane("Treba zabaliť");
  const packed = lane("Zabalené, čaká na zvoz");
  const away = lane("Na ceste");
  const row = (scope, reference) =>
    scope.locator("li").filter({ hasText: "#" + reference });
  const status = (id) =>
    db
      .prepare('SELECT status FROM "order" WHERE id=?')
      .bind(id)
      .first("status");

  await page.goto("/sk/prehlad");
  await page
    .getByRole("navigation", { name: "Administrácia" })
    .getByRole("link", { name: /^Expedícia\s*4$/ })
    .click();
  await page.waitForURL(origin + "/sk/objednavky/expedicia");

  // The oldest order is opened, with everything that belongs in the parcel.
  await packing.getByText("#2601001209").waitFor();
  await packing.getByText("49 kusov").waitFor();
  await packing.getByText("Packeta Z1234567890").waitFor();
  assert.equal(await packing.getByLabel("Číslo zásielky").count(), 0);
  assert.equal(
    await packing
      .getByRole("link", { name: "Vytlačiť štítok" })
      .getAttribute("href"),
    "/api/staff/labels?locale=sk&order=box",
  );
  await shot(page, "start");
  await button("Výtlačky sú vložené", packing).click();
  await button("Sú chránené", packing).click();
  await shot(page, "label");
  await button("Štítok je nalepený", packing).click();
  await button("Zabalené", packing).click();
  await row(packed, "2601001209").waitFor();
  await row(packed, "2601001209").getByText("Z1234567890").waitFor();

  // The next one follows. Steps can be ticked off in any order, and a
  // scanner's Enter in the number doesn't finish one.
  await packing.getByText("#2601001210").waitFor();
  await packing.getByText(/Dobierka 12,50/).waitFor();
  await packing.getByLabel("Číslo zásielky").fill("05801234567890");
  await packing.getByLabel("Číslo zásielky").press("Enter");
  await packing.getByRole("button", { name: /^Zalepiť/ }).click();
  for (const step of ["Výtlačky sú vložené", "Sú chránené", "Zabalené"])
    await button(step, packing).click();
  await row(packed, "2601001210").getByText("05801234567890").waitFor();

  // Somebody collects this one, so it is never handed to a carrier.
  await packing.getByText("#2601001211").waitFor();
  await packing.getByText("Označiť menom").waitFor();
  for (const step of [
    "Výtlačky sú vložené",
    "Sú chránené",
    "Je označená",
    "Zabalené",
  ])
    await button(step, packing).click();
  await row(packed, "2601001211").waitFor();
  await packing.getByText("Čaká na prevod").waitFor();
  await shot(page, "packed");

  // Both carriers' parcels leave at once, and that can be taken back.
  await button("Odovzdať 2 balíky").click();
  await main.getByText("Odovzdané: 2 balíky.").waitFor();
  assert.equal(await status("box"), "delivery");
  assert.equal(await status("courier"), "delivery");
  assert.equal(await status("pickup"), "prepared");
  await button("Vrátiť späť").click();
  await button("Odovzdať 2 balíky").waitFor();
  assert.equal(await status("box"), "prepared");
  await button("Odovzdať", row(packed, "2601001209")).click();
  await main.getByText(/je na ceste\./).waitFor();
  await row(away, "2601001209").waitFor();

  // The customer gets the parcel number.
  await page.goto("/sk/objednavky/box");
  await button("Odoslať hneď").first().click();
  await button("Odoslať hneď").waitFor({ state: "detached" });
  const sent = mail.find(({ html }) => html?.includes("Číslo zásielky"));
  assert.ok(sent?.html.includes("Z1234567890"));
  await page.goto("/sk/objednavky/expedicia");

  // A collected order is delivered straight away.
  await button("Zákazník si ju prevzal").click();
  await main.getByText(/je doručená\./).waitFor();
  assert.equal(await status("pickup"), "delivered");
  await button("Je doručená", row(away, "2601001213")).click();
  await row(away, "2601001213").waitFor({ state: "detached" });
  assert.equal(await status("sent"), "delivered");

  // Scanning a parcel finds its order, whatever state it is in.
  const scan = async (code) => {
    await main.getByRole("searchbox").fill(code);
    await main.getByRole("searchbox").press("Enter");
  };
  await scan("05801234567890");
  await main.getByText(/je zabalená a čaká na zvoz/).waitFor();
  await scan("2601001214");
  await main.getByText(/má stav Vo výrobe/).waitFor();
  await scan("nic");
  await main.getByText("K číslu nic sme nenašli objednávku.").waitFor();
  await scan("2601001212");
  await packing.getByText("#2601001212").waitFor();

  // A spoiled print found here keeps the order back.
  await button("Nahlásiť chybný", packing).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Čo je zlé").fill("Škrabanec");
  await button("Nahlásiť", dialog).click();
  await main.getByText(/čaká na výtlačok/).waitFor();
  await row(toPack, "2601001212").getByText("Čaká na nový výtlačok").waitFor();
  await shot(page, "blocked");

  // Labels need Packeta, which is not connected here.
  const failed = await page.request.get(
    "/api/staff/labels?locale=sk&order=box",
  );
  assert.equal(failed.status(), 502);
  assert.match(await failed.text(), /Packeta štítky teraz neposlala/);

  await page.goto("/en/orders/dispatch");
  await main.getByRole("heading", { name: "Dispatch" }).waitFor();
  await main.getByText("Packed, waiting for pickup").waitFor();
  await shot(page, "en");
});

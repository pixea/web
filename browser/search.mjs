import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { startShop } from "./local.mjs";
import { assignRole } from "./role-fixture.mjs";

test("staff find anything in the admin from one box", async (t) => {
  const { db, origin, close } = await startShop({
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

  await db
    .prepare(
      "INSERT INTO user(id,name,email,emailVerified) VALUES('zofia','Žofia Ťažká','zofia@example.invalid',1)",
    )
    .run();
  await db.batch([
    db
      .prepare(
        `INSERT INTO "order"(id,reference,email,userId,status,paid,total,created,updated,snapshot,phone)
        VALUES('first','2601001041','zofia@example.invalid','zofia','new',1,2400,?1,?1,?2,'+421 900 123 456')`,
      )
      .bind(
        new Date().toISOString(),
        JSON.stringify({
          locale: "sk",
          lines: [
            {
              item: {
                id: "a",
                productId: "canvas",
                size: { dimensions: [600, 400] },
                configuration: [],
                files: { pieces: 1, items: [] },
              },
              name: { sk: "Fotoplátno", en: "Canvas" },
              options: { sk: [], en: [] },
              perPhoto: true,
              quantity: 1,
              cents: 2400,
            },
          ],
          checkout: {
            email: "zofia@example.invalid",
            recipient: "Žofia Ťažká",
            phone: "+421 900 123 456",
            payment: "transfer",
            delivery: "courier",
          },
          destination: "Testovacia 1, 811 01 Bratislava, SK",
          deliveryFee: 0,
          paymentFee: 0,
          total: 2400,
        }),
      ),
    db
      .prepare(
        "INSERT INTO orderReply(id,orderId,body,created) VALUES('reply','first','Dobrý deň, stihne sa to do piatku?',?)",
      )
      .bind(new Date().toISOString()),
  ]);

  const buyer = await visit("customer");
  assert.equal(
    (
      await buyer.request.post("/api/staff/search", {
        data: { query: "zofia" },
      })
    ).status(),
    404,
  );
  await buyer.goto("/sk");
  await buyer.keyboard.press("Control+k");
  assert.equal(await buyer.getByRole("dialog").count(), 0);

  const page = await visit("admin");
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  t.after(() => assert.deepEqual(errors, []));
  await page.goto("/sk/objednavky/vyroba");
  await page.getByRole("button", { name: /^Hľadať/ }).click();
  const dialog = page.getByRole("dialog");
  const input = dialog.getByRole("combobox");
  await dialog.getByRole("option", { name: "Nová správa" }).waitFor();
  await input.fill("zofia taz");
  await dialog.getByRole("option", { name: /#2601001041/ }).waitFor();
  await dialog.getByRole("option", { name: /objednávky: 1/ }).waitFor();
  await shot(page, "search");
  await input.fill("PIATKU");
  await dialog.getByRole("option", { name: /stihne sa to/ }).waitFor();
  await input.fill("1041");
  await dialog.getByText("Hľadám").waitFor({ state: "detached" });
  const first = dialog.getByRole("option", { selected: true });
  await first.getByText(/Žofia Ťažká/).waitFor();
  await page.keyboard.press("Enter");
  await page.waitForURL(/\/sk\/objednavky\/first$/);
  await page
    .getByRole("heading", { name: /2601001041/ })
    .first()
    .waitFor();
  await dialog.waitFor({ state: "detached" });

  await page.keyboard.press("Control+k");
  await input.fill("hranice");
  await dialog.getByRole("option", { name: /Hranice marže/ }).waitFor();
  await input.fill("nic take tu nie je");
  await dialog.getByText(/Nič sme nenašli/).waitFor();
  await input.fill("zofia");
  await dialog.getByRole("option", { name: /Napísať: Žofia/ }).waitFor();
  await page.keyboard.press("ArrowDown");
  await dialog
    .getByRole("option", { selected: true, name: /objednávky: 1/ })
    .waitFor();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await page.waitForURL(/write=1&to=zofia/);
  await page
    .locator("main")
    .getByText("zofia@example.invalid")
    .first()
    .waitFor();

  await page.setViewportSize({ width: 390, height: 800 });
  await page
    .getByRole("banner")
    .getByRole("button", { name: "Hľadať" })
    .click();
  await input.waitFor();
  await page.keyboard.press("Escape");
  await input.waitFor({ state: "detached" });
});

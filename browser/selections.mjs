import { readFileSync } from "node:fs";
import { test } from "node:test";
import { unzipSync } from "fflate";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { startShop } from "./local.mjs";
import { assignRole } from "./role-fixture.mjs";

test("a client sends a selection and the photographer works with it", async (t) => {
  const { db, mf, origin, close } = await startShop({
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

  const bucket = await mf.getR2Bucket("PHOTOS");
  const pro = await visit("photographer");
  const button = (on, name) => on.getByRole("button", { name, exact: true });
  await db
    .prepare(
      "INSERT INTO customerPrice(userId,productId,percent,revision,changedBy) SELECT 'photographer',id,20,'r','x' FROM product",
    )
    .run();
  await db
    .prepare("UPDATE product SET files=?")
    .bind(JSON.stringify({ piecePerFile: true, min: 1, max: 4 }))
    .run();

  await pro.goto("/sk/galeria/sprava");
  await pro.locator("input[name=title]").fill("Svadba Vzorovcov");
  await pro.locator("input[name=client]").fill("Jana Vzorová");
  await button(pro, "Vytvoriť").click();
  await pro.waitForURL(/sprava\/[\da-f-]{36}$/);
  const path = new URL(pro.url()).pathname;
  const id = path.split("/").pop();
  const photo = readFileSync("public/family.jpg");
  const names = ["IMG_1.jpg", "IMG_2.jpg", "IMG_3.jpg", "IMG_4.jpg"];
  const ids = [];
  for (const [i, name] of names.entries()) {
    ids.push(crypto.randomUUID());
    await db
      .prepare(
        "INSERT INTO galleryPhoto(id,galleryId,name,size,ready,created) VALUES(?,?,?,?,1,?)",
      )
      .bind(ids[i], id, name, photo.length, "2026-12-01 10:00:0" + i)
      .run();
    for (const key of ["original", "thumbnail"])
      await bucket.put(key + "/gallery/" + id + "/" + ids[i], photo, {
        customMetadata: { width: "960", height: "640" },
      });
  }

  // Parts of the gallery.
  await pro.reload();
  const tick = (name) =>
    pro.getByRole("checkbox", { name: "Vybrať " + name, exact: true });
  await tick("IMG_1.jpg").check();
  await tick("IMG_2.jpg").check();
  await pro.getByLabel("Časť galérie").fill("Obrad");
  await shot(pro, "studio-gallery");
  await button(pro, "Presunúť do časti").click();
  await pro.getByRole("heading", { name: /^Obrad 2$/ }).waitFor();
  await pro.getByRole("heading", { name: /^Ostatné 2$/ }).waitFor();
  const zip = await (async () => {
    await tick("IMG_1.jpg").check();
    await tick("IMG_3.jpg").check();
    return pro
      .getByRole("link", { name: "Stiahnuť", exact: true })
      .getAttribute("href");
  })();
  const archive = await pro.request.get(zip);
  assert.equal(archive.status(), 200);
  assert.deepEqual(Object.keys(unzipSync(await archive.body())), [
    "001-IMG_1.jpg",
    "003-IMG_3.jpg",
  ]);

  // Sharing without downloads and prints.
  await button(pro, "Vytvoriť odkaz").click();
  await pro.waitForURL(/tab=sharing/);
  const link = await pro.locator("main input[readonly]").inputValue();
  const allow = (name) => pro.getByRole("checkbox", { name, exact: true });
  await allow("Stiahnuť originály").uncheck();
  await allow("Objednať tlač v Pixea").uncheck();
  await button(pro.locator("#permissions"), "Uložiť").click();
  await pro.getByText("Uložené", { exact: true }).waitFor();

  const context = await browser.newContext({ baseURL: origin });
  t.after(() => context.close());
  const client = await context.newPage();
  client.setDefaultTimeout(15_000);
  await client.goto(link);
  await client
    .getByRole("heading", { name: "Svadba Vzorovcov", exact: true })
    .waitFor();
  assert.equal(await client.locator("main a[download]").count(), 0);
  assert.equal(await client.getByText(/Objednať tlač/).count(), 0);
  const revision = zip.match(/v=(\d+)/)[1];
  const files = (query) =>
    client.request.get(`/api/gallery/${id}?v=${Number(revision) + 1}&${query}`);
  assert.equal((await files("photo=" + ids[0] + "&preview")).status(), 200);
  assert.equal((await files("photo=" + ids[0])).status(), 404);
  assert.equal((await files("part=1")).status(), 404);
  assert.match(await client.locator("footer").innerText(), /IČO/);
  assert.equal(
    await client.locator("footer a").first().getAttribute("href"),
    origin + "/sk",
  );

  // The permission counts at once in an open gallery.
  await allow("Stiahnuť originály").check();
  await allow("Objednať tlač v Pixea").check();
  await button(pro.locator("#permissions"), "Uložiť").click();
  await pro.waitForTimeout(500);
  await client.reload();
  await client.locator("main a[download]").first().waitFor();
  assert.equal((await files("photo=" + ids[0])).status(), 200);

  // Picking, notes and sending.
  await client
    .getByRole("group", { name: "Časti galérie" })
    .getByRole("button", { name: "Obrad" })
    .click();
  assert.equal(
    await client.locator("main li button[aria-haspopup]").count(),
    2,
  );
  await button(client, "Všetky fotky").click();
  await button(client, "Obľúbená IMG_2.jpg").click();
  await button(client, "Obľúbená IMG_4.jpg").click();
  await shot(client, "client-gallery");
  assert.equal(
    await db.prepare("SELECT count(*) n FROM gallerySelection").first("n"),
    0,
  );
  const send = client.getByRole("dialog");
  await button(client, "Odoslať výber").click();
  await send.getByLabel(/^Vaše meno/).fill("Jana");
  await send.getByLabel("IMG_2.jpg").fill("Prosím čiernobielo");
  await shot(client, "client-send");
  await button(send, "Odoslať fotografovi").click();
  await send.getByText("Výber je odoslaný").waitFor();
  await button(send, "Hotovo").click();
  const stored = async () =>
    (await db.prepare("SELECT * FROM gallerySelection").all()).results;
  const [first] = await stored();
  assert.deepEqual(JSON.parse(first.photos), [
    { id: ids[1], note: "Prosím čiernobielo" },
    { id: ids[3] },
  ]);

  // The photographer sees it everywhere it matters.
  await pro.goto("/sk/galeria/sprava");
  await pro.getByText("Jana: výber 2 fotiek").waitFor();
  await pro.getByText("Klient vybral 2 fotky").waitFor();
  await shot(pro, "studio-galleries");
  await pro.goto("/sk/studio/klienti");
  await pro.getByText("Poslal výber").waitFor();
  await shot(pro, "studio-clients");
  await pro.getByRole("link", { name: /^Pozrieť výber/ }).click();
  await pro.getByText("Prosím čiernobielo").waitFor();
  await shot(pro, "studio-selection");
  await button(pro, "Označiť ako vybavené").click();
  await button(pro, "Vrátiť medzi nové").waitFor();
  assert.ok((await stored())[0].seen);

  // Sending again replaces the same selection and makes it new.
  await button(client, "Obľúbená IMG_1.jpg").click();
  await button(client, "Odoslať výber").click();
  await button(send, "Odoslať fotografovi").click();
  await send.getByText("Výber je odoslaný").waitFor();
  const again = await stored();
  assert.equal(again.length, 1);
  assert.equal(again[0].seen, null);
  assert.equal(JSON.parse(again[0].photos).length, 3);

  await pro.goto(path + "?tab=sharing");
  await pro.getByText("Galéria otvorená").waitFor();
  assert.ok(
    await db
      .prepare("SELECT opened AND downloaded ok FROM gallery")
      .first("ok"),
  );
  await shot(pro, "studio-sharing");

  // Prints of the selection for the photographer.
  await pro.goto(path + "?tab=selection");
  await button(pro, "Objednať tlač").click();
  await shot(pro, "studio-prints");
  await pro
    .getByRole("dialog")
    .getByRole("button", { name: /^Vybrať / })
    .first()
    .click();
  await pro.waitForURL(/\/objednavka\/polozka\//);
  const cart = JSON.parse(
    await db
      .prepare("SELECT cart FROM user WHERE id='photographer'")
      .first("cart"),
  );
  assert.deepEqual(
    cart.items[0].files.items.map(({ id }) => id),
    [ids[0], ids[1], ids[3]],
  );

  // The price list with the agreed discount and own selling prices.
  await pro.goto("/sk/studio/cennik");
  await pro.getByText("Vaša zľava 20 %").first().waitFor();
  await pro
    .getByLabel(/^Predáte za, /)
    .first()
    .fill("25");
  await pro
    .getByLabel(/^Kusy, /)
    .first()
    .fill("3");
  await button(pro, "Kopírovať ponuku").waitFor();
  await shot(pro, "studio-prices");
  await pro.reload();
  assert.equal(
    await pro
      .getByLabel(/^Predáte za, /)
      .first()
      .inputValue(),
    "25",
  );
  await pro.goto("/sk/studio/znacka");
  await pro.getByRole("heading", { level: 1, name: "Moja značka" }).waitFor();
  await shot(pro, "studio-brand");

  // Nobody else gets in.
  const buyer = await visit("customer");
  for (const page of ["klienti", "objednavky", "cennik", "znacka"])
    assert.equal((await buyer.request.get("/sk/studio/" + page)).status(), 404);
  assert.ok(
    !(await (await buyer.request.get(path + "?tab=selection")).text()).includes(
      "čiernobielo",
    ),
  );
});

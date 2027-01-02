import { readFileSync, writeFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { startShop } from "./local.mjs";
import { assignRole } from "./role-fixture.mjs";

test("a photographer protects, marks and extends a shared gallery and orders for a client", async (t) => {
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
  const id = crypto.randomUUID();
  const host = new URL(origin).host;
  const photo = readFileSync("public/family.jpg");
  await db
    .prepare("UPDATE photographer SET name='Štúdio Lipa' WHERE userId=?")
    .bind("photographer")
    .run();
  await db
    .prepare(
      "INSERT INTO gallery(id,photographerId,title,host,created) VALUES(?,'photographer','Svadba',?,'2026-12-01')",
    )
    .bind(id, host)
    .run();
  const ids = [];
  for (const i of [0, 1, 2]) {
    ids.push(crypto.randomUUID());
    await db
      .prepare(
        "INSERT INTO galleryPhoto(id,galleryId,name,size,ready,created) VALUES(?,?,?,?,1,?)",
      )
      .bind(ids[i], id, `IMG_${i}.jpg`, photo.length, "2026-12-01 10:00:0" + i)
      .run();
    for (const key of ["original", "thumbnail"])
      await bucket.put(key + "/gallery/" + id + "/" + ids[i], photo, {
        customMetadata: { width: "960", height: "640" },
      });
  }

  // My brand: phone and signature.
  await pro.goto("/sk/studio/znacka");
  await pro.getByLabel(/^Telefón pre klientov/).fill("+421 900 123 456");
  await pro.getByLabel(/^Podpis v správach/).fill("Maya, Štúdio Lipa");
  const slug = pro.locator("input[name=slug]");
  if (await slug.count()) await slug.fill("lipa");
  await button(pro, "Uložiť").click();
  await pro.getByText("Uložené", { exact: true }).first().waitFor();

  const path = "/sk/galeria/sprava/" + id;
  await pro.goto(path);
  await button(pro, "Vytvoriť odkaz").click();
  await pro.waitForURL(/tab=sharing/);
  const link = await pro.locator("main input[readonly]").inputValue();
  const saved = async (form) => {
    await button(pro.locator(form), "Uložiť").click();
    await pro.getByText("Uložené", { exact: true }).waitFor();
    await pro.reload();
  };
  await pro.getByLabel(/^E-mail klienta/).fill("jana@example.invalid");
  await pro.getByLabel("Pripomenúť týždeň pred koncom").check();
  await pro.getByLabel(/^Koľko fotiek má vybrať/).fill("2");
  await pro.getByLabel(/^Poznámka iba pre vás/).fill("Volať až večer");
  await saved("#details");
  await pro.getByLabel("Chrániť heslom").check();
  await pro.getByLabel(/^Heslo/).fill("lipa-2026");
  await pro.getByLabel("Názov štúdia cez náhľady").check();
  await saved("#permissions");
  await shot(pro, "options-sharing");
  const row = await db
    .prepare("SELECT * FROM gallery WHERE id=?")
    .bind(id)
    .first();
  assert.deepEqual(
    [row.agreed, row.remind, row.watermark, row.clientEmail, row.note],
    [2, 1, 1, "jana@example.invalid", "Volať až večer"],
  );
  assert.ok(!JSON.stringify(row).includes("lipa-2026"));
  const marks = async () =>
    (await bucket.list({ prefix: "marked/gallery/" + id + "/" })).objects
      .length;
  assert.equal(await marks(), 3);

  // The link alone is not enough.
  const context = await browser.newContext({
    baseURL: origin,
    viewport: { width: 390, height: 844 },
  });
  t.after(() => context.close());
  const client = await context.newPage();
  client.setDefaultTimeout(15_000);
  const view = `/api/gallery/${id}?v=`;
  await client.goto(link);
  const field = client.getByLabel("Heslo od fotografa");
  await field.waitFor();
  const revision = () =>
    db
      .prepare("SELECT revision FROM gallery WHERE id=?")
      .bind(id)
      .first("revision");
  // The link opens on the studio's own address, where its cookies live.
  const get = async (query) => {
    const [status, bytes] = await client.evaluate(
      async (url) => {
        const response = await fetch(url);
        return [
          response.status,
          Array.from(new Uint8Array(await response.arrayBuffer())),
        ];
      },
      view + (await revision()) + "&" + query,
    );
    return { status: () => status, body: () => Buffer.from(bytes) };
  };
  assert.equal((await get("photo=" + ids[0] + "&preview")).status(), 404);
  await shot(client, "options-password");
  await field.fill("zle-heslo");
  await button(client, "Otvoriť galériu").click();
  await client.getByText("Heslo nesedí.", { exact: false }).waitFor();
  await field.fill("lipa-2026");
  await button(client, "Otvoriť galériu").click();
  await client.getByRole("heading", { name: "Svadba", exact: true }).waitFor();

  // Only marked previews, no originals, no prints.
  const preview = await get("photo=" + ids[0] + "&preview");
  assert.equal(preview.status(), 200);
  const marked = await preview.body();
  assert.notDeepEqual(marked, photo);
  if (process.env.REVIEW_SHOTS)
    writeFileSync(process.env.REVIEW_SHOTS + "/options-marked.jpg", marked);
  assert.equal((await get("photo=" + ids[0])).status(), 404);
  assert.equal((await get("part=1")).status(), 404);
  assert.equal(await client.locator("main a[download]").count(), 0);
  assert.equal(
    await client.getByRole("link", { name: "+421 900 123 456" }).count(),
    1,
  );
  await client.getByText(/čaká na výber 2 fotiek/).waitFor();
  const like = (name) => button(client, "Obľúbená " + name);
  await like("IMG_0.jpg").click();
  await client.getByText(/Zostáva 1\./).waitFor();
  await like("IMG_2.jpg").click();
  await client.getByText(/Máte ich všetky/).waitFor();
  await shot(client, "options-client");

  // More photos join a shared gallery without upsetting the selection.
  const before = await revision();
  await pro.goto(path);
  const input = pro.locator("main input[type=file]").first();
  await input.setInputFiles([
    { name: "IMG_1.jpg", mimeType: "image/jpeg", buffer: photo },
    { name: "IMG_3.jpg", mimeType: "image/jpeg", buffer: photo },
  ]);
  await pro.getByText(/Už v galérii: 1 fotka/).waitFor();
  await shot(pro, "options-duplicate");
  await button(pro, "Preskočiť ich").click();
  await pro
    .getByRole("checkbox", { name: "Vybrať IMG_3.jpg", exact: true })
    .waitFor();
  assert.equal(await revision(), before);
  assert.equal(await marks(), 4);
  await client.reload();
  await client.getByText(/Máte ich všetky/).waitFor();
  const order = await client
    .locator("main li button[aria-pressed]")
    .evaluateAll((all) => all.map((el) => el.getAttribute("aria-label")));
  assert.deepEqual(
    order.map((name) => name.match(/IMG_\d/)[0]),
    ["IMG_0", "IMG_1", "IMG_2", "IMG_3"],
  );

  // A preview that lost its mark stays hidden and can be repaired.
  await bucket.delete("marked/gallery/" + id + "/" + ids[1]);
  assert.equal((await get("photo=" + ids[1] + "&preview")).status(), 404);
  await pro.goto(path + "?tab=sharing");
  await pro.getByText(/Nápis ešte nemá 1 fotka/).waitFor();
  await saved("#permissions");
  assert.equal(await marks(), 4);

  // A new password closes the gallery again.
  await pro.getByLabel(/^Nové heslo/).fill("ine-heslo");
  await saved("#permissions");
  assert.equal((await get("photo=" + ids[0] + "&preview")).status(), 404);
  await client.reload();
  await field.waitFor();

  // Own orders: on their page, in the gallery, and again into the cart.
  const product = await db.prepare("SELECT * FROM product LIMIT 1").first();
  const size = { dimensions: [300, 200] };
  const item = {
    id: crypto.randomUUID(),
    productId: product.id,
    size,
    configuration: {},
    files: {
      pieces: 1,
      items: [
        {
          id: crypto.randomUUID(),
          s3Key: "gallery/" + id + "/" + ids[0],
          name: "IMG_0.jpg",
          size: photo.length,
          type: "image/jpeg",
          metadata: { width: 960, height: 640, gallery: "Svadba" },
        },
      ],
    },
  };
  const orderId = crypto.randomUUID();
  await db
    .prepare(
      `INSERT INTO "order"(id,userId,email,reference,created,status,total,snapshot) VALUES(?,'photographer','photographer@example.invalid','PX-77',?,'delivery',1840,?)`,
    )
    .bind(
      orderId,
      new Date().toISOString(),
      JSON.stringify({
        lines: [
          {
            item,
            name: { sk: "Fotoobraz", en: "Canvas" },
            quantity: 1,
            unit: 1840,
            total: 1840,
          },
        ],
        reward: { source: "customer", cents: 460 },
        checkout: {
          delivery: "courier",
          payment: "transfer",
          recipient: "Jana Vzorová",
          unpriced: true,
          address: {},
        },
      }),
    )
    .run();
  await pro.goto(path + "?tab=orders");
  await pro.getByText(/priamo klientovi Jana Vzorová/).waitFor();
  await pro.goto("/sk/studio/objednavky");
  await pro.getByText(/4,60/).waitFor();
  await shot(pro, "options-orders");
  await button(pro, "Objednať znova").click();
  await pro.waitForURL(/\/sk\/objednavka$/);
  const cart = JSON.parse(
    await db
      .prepare("SELECT cart FROM user WHERE id='photographer'")
      .first("cart"),
  );
  assert.equal(cart.items.length, 1);
  assert.equal(cart.items[0].files.items[0].s3Key, item.files.items[0].s3Key);
  assert.notEqual(cart.items[0].id, item.id);
});

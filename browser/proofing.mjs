import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import sharp from "sharp";
import { unzipSync } from "fflate";
import { startShop } from "./local.mjs";

test("watermarked gallery, one selection, private editing, release on the same link", async (t) => {
  const { db, origin, close } = await startShop({ checkout: true });
  t.after(close);
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  t.after(() => browser.close());
  const newPage = async (width) => {
    const page = await browser.newPage({
      baseURL: origin,
      viewport: { width, height: 900 },
    });
    page.setDefaultTimeout(13000);
    await page.route("**/*", (route) =>
      new URL(route.request().url()).origin === origin
        ? route.continue()
        : route.abort(),
    );
    return page;
  };
  const owner = await newPage(1200),
    client = await newPage(390),
    second = await newPage(1200);
  const token = crypto.randomUUID();
  await db
    .prepare(
      "INSERT INTO user(id,email,emailVerified,roles) VALUES ('pro','pro@example.invalid',1,json_array('customer','photographer'))",
    )
    .run();
  await db
    .prepare(
      "INSERT INTO session(sessionToken,userId,expires) VALUES (?,'pro',?)",
    )
    .bind(token, Date.now() + 600000)
    .run();
  await db
    .prepare("INSERT INTO photographer(userId,name) VALUES ('pro','Studio')")
    .run();
  await owner
    .context()
    .addCookies([{ url: origin, name: "authjs.session-token", value: token }]);
  const btn = (p, name) => p.getByRole("button", { name, exact: true });
  const shot = async (page, key) => {
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    if (process.env.GALLERY_SHOTS)
      await page.screenshot({
        path: process.env.GALLERY_SHOTS + "/" + key + ".png",
        fullPage: true,
        mask: [page.locator("main input[readonly]")],
      });
  };
  await owner.goto("/en/gallery/manage");
  await owner.locator("main input[name=title]").fill("Proofs");
  await btn(owner, "Create gallery").click();
  await owner.waitForURL(/\/manage\/[0-9a-f-]{36}$/);
  const id = owner.url().split("/").pop();
  const first = await sharp(readFileSync("public/family.jpg"))
    .resize(880, 580)
    .jpeg()
    .toBuffer();
  const file = (name, buffer = first) => ({
    name: name + ".jpg",
    mimeType: "image/jpeg",
    buffer,
  });
  await owner
    .locator("main input[type=file]")
    .setInputFiles([file("one"), file("two"), file("three")]);
  await owner.getByText("Private · 3 / 500").waitFor();
  await owner.locator("input[value=selection]").check();
  await shot(owner, "setup");
  await btn(owner, "Create private link").click();
  const link = await owner.locator("main input[readonly]").inputValue();
  const state = () =>
    db
      .prepare("SELECT delivery,revision,selection FROM gallery WHERE id=?")
      .bind(id)
      .first();
  const rows = () =>
    db
      .prepare(
        "SELECT id,sourceId FROM galleryPhoto WHERE galleryId=? AND ready=1 ORDER BY created,id",
      )
      .bind(id)
      .all()
      .then((r) => r.results);
  const [a, b] = await rows();
  const url = async (photo) =>
    "/api/gallery/" +
    id +
    "?v=" +
    (await state()).revision +
    (photo ? "&photo=" + photo : "&part=1");
  assert.equal((await state()).delivery, "selection");
  const denied = async (path) =>
    assert.equal((await client.request.get(path)).status(), 404);
  await client.goto(link);
  await second.goto(link);
  for (const p of [client, second]) {
    await btn(p, "Select two.jpg").waitFor();
    assert.equal(await p.locator("a[download],#prints").count(), 0);
  }
  const full = await url(a.id);
  for (const path of [
    full,
    full + "&owner=1",
    await url(),
    (await url()) + "&preview",
  ])
    await denied(path);
  const thumb = await client.request.get(full + "&preview");
  assert.equal(thumb.status(), 200);
  assert.match(thumb.headers()["cache-control"], /no-store/);
  const meta = await sharp(await thumb.body()).metadata();
  assert.equal(meta.width, 704);
  const raw = await owner.request.get(full + "&preview&owner=1");
  assert.equal((await sharp(await raw.body()).metadata()).width, 880);
  await btn(client, "Select one.jpg").click();
  await btn(client, "Select three.jpg").click();
  await shot(client, "picks");
  await btn(client, "Send selection").click();
  await btn(client, "Back").click();
  assert.equal((await state()).selection, null);
  await btn(client, "Send selection").click();
  await btn(client, "Send · 2").click();
  await client.getByText(/Selection sent/).waitFor();
  const submitted = (await state()).selection;
  assert.equal(JSON.parse(submitted).length, 2);
  assert.ok(!JSON.parse(submitted).includes(b.id));
  await btn(second, "Select two.jpg").click();
  await btn(second, "Send selection").click();
  await btn(second, "Send · 1").click();
  await second.getByRole("alert").waitFor();
  assert.equal((await state()).selection, submitted);
  await owner.reload();
  await owner.getByText(/Client selection/).waitFor();
  assert.equal(await owner.locator("main li").count(), 2);
  const send = btn(owner, "Deliver edited shots");
  assert.ok(await send.isDisabled());
  const edit = await sharp(first).greyscale().jpeg().toBuffer();
  for (const [i, name] of ["A", "C"].entries()) {
    await owner
      .locator("main li")
      .nth(i)
      .locator("input[type=file]")
      .setInputFiles(file(name, edit));
    await owner.getByText("Edited · " + name + ".jpg").waitFor();
    const latest = (await rows()).at(-1);
    await denied(await url(latest.id));
    await denied((await url(latest.id)) + "&preview");
    await denied(await url());
    if (i === 0) assert.ok(await send.isDisabled());
  }
  await shot(owner, "ready");
  await send.click();
  await owner.getByText("Edited shots delivered").waitFor();
  await client.goto(link);
  await client.getByText(/Edited shots · 2/).waitFor();
  await client.locator("#prints").waitFor();
  await denied(await url(a.id));
  await denied((await url(b.id)) + "&preview");
  assert.equal(await client.locator("main li a[download]").count(), 2);
  const zip = unzipSync(
    new Uint8Array(await (await client.request.get(await url())).body()),
  );
  assert.equal(Object.keys(zip).length, 2);
  for (const bytes of Object.values(zip))
    assert.deepEqual(Buffer.from(bytes), edit);
  await client.locator("#prints button.btn-main").first().click();
  await client.frameLocator("iframe").locator("main img").first().waitFor();
  const cartId = (await client.context().cookies()).find(
    (c) => c.name === "cartId",
  ).value;
  const cart = JSON.parse(
    await db
      .prepare('SELECT content FROM "guest-cart" WHERE id=?')
      .bind(cartId)
      .first("content"),
  );
  assert.deepEqual(
    cart.items[0].files.items.map((item) => item.name),
    ["A.jpg", "C.jpg"],
  );
});

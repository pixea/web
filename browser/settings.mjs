import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium } from "playwright";
import { startShop } from "./local.mjs";

test("staff settings persist for one print and feed the customer editor", async (t) => {
  const { db, origin, close, mail } = await startShop();
  let browser;
  t.after(async () => {
    await browser?.close();
    await close();
  });
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });

  const page = await browser.newPage({
    baseURL: origin,
    viewport: { width: 390, height: 844 },
  });
  page.setDefaultTimeout(15000);
  await page.route("**/*", (route) =>
    new URL(route.request().url()).origin === origin
      ? route.continue()
      : route.abort(),
  );
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const read = (id) =>
    db.prepare("SELECT * FROM product WHERE id=?").bind(id).first();
  await db
    .prepare(
      `INSERT INTO product (id, name, slug, size, status, files, pricing)
      VALUES ('panel','{"en":"Panel","sk":"Panel"}','{"en":"panel","sk":"panel"}',
      '{"options":[{"dimensions":[200,300]}]}','active','{"piecePerFile":true}',
      '{"formula":"files.totalPieces * 3"}')`,
    )
    .run();
  const original = await read("sample");
  const other = await read("panel");
  const sessions = {};
  for (const role of ["admin", "customer"]) {
    sessions[role] = crypto.randomUUID();
    await db
      .prepare("INSERT INTO user(id,email,name,role) VALUES(?,?,?,?)")
      .bind(role, role + "@example.invalid", role, role)
      .run();
    await db
      .prepare("INSERT INTO session(sessionToken,userId,expires) VALUES(?,?,?)")
      .bind(sessions[role], role, Date.now() + 300000)
      .run();
  }
  const login = (role) =>
    page.context().addCookies([
      {
        url: origin,
        name: "authjs.session-token",
        value: sessions[role],
        httpOnly: true,
      },
    ]);
  const main = page.locator("main");
  const button = (name) => main.getByRole("button", { name, exact: true });
  const click = (name) => button(name).click();
  const field = (label) => main.getByLabel(label, { exact: true });
  const save = async () => {
    await click("Save");
    await main.getByText("Saved", { exact: true }).waitFor();
  };
  await login("admin");
  await page.goto("/en/products/sample");
  await click("Add size");
  await field("Width (mm)").last().fill("130");
  await field("Height (mm)").last().fill("180");
  await field("Default").last().check();
  await button("Move up").last().click();
  await click("Add text field");
  await field("Question (SK)").fill("Poznámka");
  await field("Question (EN)").fill("Note");
  await click("Add multiple choice");
  await field("Question (SK)").last().fill("Papier");
  await field("Question (EN)").last().fill("Paper");
  await field("Required").last().check();
  await field("Choice (SK)").fill("Matný");
  await field("Choice (EN)").fill("Matte");
  await click("Add choice");
  await field("Choice (SK)").last().fill("Lesklý");
  await field("Choice (EN)").last().fill("Gloss");
  await field("Default").last().check();
  await button("Move up").last().click();
  await main
    .getByRole("group", { name: "Question 2" })
    .getByRole("button", { name: "Move up" })
    .first()
    .click();
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  );
  await save();
  assert.ok(await field("Default").first().isChecked());
  assert.ok(await field("Default").nth(2).isChecked());
  assert.ok(await field("Required").first().isChecked());
  if (process.env.SETTINGS_SHOTS) {
    for (const width of [390, 1320]) {
      await page.setViewportSize({ width, height: 900 });
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({
        path: process.env.SETTINGS_SHOTS + "/settings-" + width + ".png",
        fullPage: true,
        animations: "disabled",
      });
    }
  }
  const saved = await read("sample");
  assert.deepEqual(JSON.parse(saved.size).options[0], {
    dimensions: [130, 180],
    common: true,
  });
  const [paper, note] = JSON.parse(saved.configuration);
  assert.equal(paper.name.en, "Paper");
  assert.equal(note.name.en, "Note");
  assert.ok(paper.required);
  assert.equal(paper.default, paper.options[0].id);
  assert.equal(paper.options[0].name.en, "Gloss");
  for (const key of [
    "name",
    "description",
    "image",
    "pricing",
    "slug",
    "files",
    "status",
  ]) {
    assert.equal(saved[key], original[key]);
  }
  await field("Default").nth(2).uncheck();
  await save();
  assert.equal(
    JSON.parse((await read("sample")).configuration)[0].default,
    undefined,
  );
  await page.reload();
  assert.equal(await field("Choice (EN)").first().inputValue(), "Gloss");
  await field("Choice (EN)").first().fill("Glossy");
  await save();
  assert.deepEqual(await read("panel"), other);
  const current = await read("sample");
  await page.reload();
  const values = main.locator('input[name="values"]');
  const data = JSON.parse(await values.inputValue());
  for (const [edit, message] of [
    [(draft) => (draft.size.options[0].dimensions[0] = -1), "Use unique"],
    [
      (draft) => (draft.configuration[0].options = []),
      "Fill in both languages",
    ],
    [
      (draft) => (draft.configuration[0].default = "missing"),
      "Select an existing choice",
    ],
  ]) {
    const draft = structuredClone(data);
    edit(draft);
    await values.evaluate((el, input) => {
      el.value = input;
    }, JSON.stringify(draft));
    await click("Save");
    await main.getByRole("alert").filter({ hasText: message }).waitFor();
  }
  await page.reload();
  await field("Width (mm)").first().fill("140");
  await main.locator('input[name="updated"]').evaluate((el) => {
    el.value = "stale";
  });
  await click("Save");
  await main
    .getByRole("alert")
    .filter({ hasText: "Reload the page" })
    .waitFor();
  await page.reload();
  await field("Width (mm)").first().fill("140");
  await login("customer");
  await click("Save");
  await main
    .getByRole("alert")
    .filter({ hasText: "Only administrators" })
    .waitFor();
  assert.deepEqual(await read("sample"), current);

  await page.context().clearCookies();
  await page.goto("/en/product/photo-print");
  await main.getByText("Glossy, Matte").waitFor();
  await main.locator('a[href*="?productId="]').click();
  const photo = await page.evaluate(
    () =>
      document.createElement("canvas").toDataURL("image/jpeg").split(",")[1],
  );
  await main
    .locator('input[type="file"]')
    .first()
    .setInputFiles({
      name: "paper.jpg",
      mimeType: "image/jpeg",
      buffer: Buffer.from(photo, "base64"),
    });
  await main
    .locator('img[src*="/api/s3/thumbnail/"]')
    .first()
    .waitFor({ timeout: 20000 });
  await main.getByRole("radio", { name: /Glossy/ }).waitFor();
  await login("admin");
  await page.goto("/sk/produkty/panel");
  assert.equal(await field("Šírka (mm)").inputValue(), "200");
  assert.deepEqual(errors, []);
  assert.deepEqual(mail, []);
});

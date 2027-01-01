import { assignRole } from "./role-fixture.mjs";
import { leaveFiles } from "./files.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium } from "playwright";
import { startShop } from "./local.mjs";
import { purchase } from "./purchase.mjs";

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
      .prepare("INSERT INTO user(id,email,name,emailVerified) VALUES(?,?,?,1)")
      .bind(role, role + "@example.invalid", role)
      .run();
    await assignRole(db, role, role);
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
    await page
      .locator(".toast-viewport li")
      .filter({ hasText: message })
      .last()
      .waitFor();
  }
  await page.reload();
  await field("Width (mm)").first().fill("140");
  await main.locator('input[name="updated"]').evaluate((el) => {
    el.value = "stale";
  });
  await click("Save");
  await page
    .locator(".toast-viewport li")
    .filter({ hasText: "Reload the page" })
    .waitFor();
  await page.reload();
  await field("Width (mm)").first().fill("140");
  await login("customer");
  await click("Save");
  await page
    .locator(".toast-viewport li")
    .filter({ hasText: "Only administrators" })
    .waitFor();
  assert.deepEqual(await read("sample"), current);

  await page.context().clearCookies();
  await page.goto("/en/product/photo-print");
  await main
    .getByRole("listitem")
    .filter({ hasText: /^Glossy/ })
    .waitFor();
  await main
    .getByRole("listitem")
    .filter({ hasText: /^Matte/ })
    .waitFor();
  await main.locator('a[href*="?productId="]').first().click();
  // The product page has a file input of its own for trying a size.
  await page.waitForURL(/\?productId=/);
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
  await leaveFiles(page);
  await main.getByRole("button", { name: "Edit photos" }).click();
  await main
    .locator('img[src*="/api/s3/thumbnail/"]')
    .first()
    .waitFor({ timeout: 20000 });
  await main.getByRole("button", { name: "Done" }).click();
  await main.getByRole("radio", { name: /Glossy/ }).waitFor();
  await login("admin");
  await page.goto("/sk/produkty/panel");
  assert.equal(await field("Šírka (mm)").inputValue(), "200");
  assert.deepEqual(errors, []);
  assert.deepEqual(mail, []);
});

test("staff find, edit and remove records on narrow and wide layouts", async (t) => {
  const { db, admin, customer, errors, shot } = await purchase(
    t,
    process.env.SETTINGS_SHOTS,
  );
  const main = admin.locator("main");
  const user = () =>
    db.prepare("SELECT * FROM user WHERE id='customer'").first();
  const search = main.getByRole("searchbox");
  const modal = admin.getByRole("alertdialog");
  const capture = async (name) => {
    await shot(admin, name);
    await shot(admin, name, 390);
  };
  await db
    .prepare(
      `UPDATE user SET name='Maya Nová',company='Foto štúdio',
    address='{"city":"Košice","country":"sk"}',cart='{"items":[]}' WHERE id='customer'`,
    )
    .run();
  await db
    .prepare("UPDATE user SET name='Martin Biely' WHERE id='admin'")
    .run();
  await db
    .prepare(
      `INSERT INTO user(id,email,name) VALUES ('guest','guest@example.invalid','Lena Malá')`,
    )
    .run();
  await db
    .prepare(
      `INSERT INTO product (id, name, slug, size, status, files, pricing, image)
    VALUES ('panel','{"en":"Photo panel","sk":"Fotopanel"}','{"en":"panel","sk":"panel"}',
    '{"options":[{"dimensions":[200,300]}]}','draft','{"piecePerFile":false}',
    '{"formula":"files.totalPieces * 3"}','panel.jpg')`,
    )
    .run();
  await admin.goto("/en/products");
  await capture("products");
  await search.fill("panel");
  assert.equal(await main.locator("tbody tr").count(), 1);
  const remove = main.getByRole("button", { name: "Delete", exact: true });
  await remove.click();
  await modal.getByRole("button", { name: "Cancel" }).click();
  await modal.waitFor({ state: "hidden" });
  assert.ok(await remove.evaluate((el) => document.activeElement === el));
  await remove.press("Enter");
  await shot(admin, "confirm", 390);
  await modal.getByRole("button", { name: "Delete" }).click();
  await modal.waitFor({ state: "hidden" });
  await main.getByText("No matches.").waitFor();
  assert.equal(
    await db.prepare("SELECT count(*) FROM product").first("count(*)"),
    1,
  );
  await main.getByRole("link", { name: "Add", exact: true }).click();
  await main.getByLabel("Name (EN)").fill("Print on canvas");
  await main.getByLabel("Name (SK)").fill("Fotoplátno");
  await main.getByLabel("Width (mm)").fill("200");
  await main.getByLabel("Height (mm)").fill("300");
  assert.equal(
    await main.getByLabel("URL slug (SK)").inputValue(),
    "fotoplatno",
  );
  await capture("create");
  await main.getByRole("radio", { name: /JSON/ }).click();
  const json = main.getByLabel("Product JSON");
  const draft = JSON.parse(await json.inputValue());
  assert.equal(draft.slug.en, "print-on-canvas");
  assert.deepEqual(draft.size.options[0].dimensions, [200, 300]);
  draft.pricing.formula = "files.totalPieces * 9";
  await json.fill(JSON.stringify(draft, null, 2));
  await capture("json");
  await main.getByRole("button", { name: "Save" }).click();
  await main.getByRole("heading", { name: draft.name.en }).waitFor();
  assert.equal(
    await db
      .prepare("SELECT count(*) FROM product WHERE status='draft'")
      .first("count(*)"),
    1,
  );
  await admin.goto("/sk/pouzivatelia");
  const access = main
    .getByRole("row")
    .filter({ hasText: "customer@example.invalid" });
  await access.getByRole("link", { name: "Upraviť" }).click();
  await main.getByRole("checkbox", { name: "Fotograf", exact: true }).check();
  await main.getByRole("button", { name: "Uložiť", exact: true }).click();
  await main.getByRole("button", { name: "Uložené", exact: true }).waitFor();
  await admin.goto("/sk/pouzivatelia");
  await access.getByText("Fotograf", { exact: true }).waitFor();
  await capture("users-sk");
  await admin.setViewportSize({ width: 320, height: 780 });
  assert.equal(
    await admin.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    ),
    0,
  );
  await admin.setViewportSize({ width: 390, height: 900 });
  await search.fill("MAYA");
  const edit = main.getByRole("link", { name: "Upraviť" });
  await edit.click();
  await admin.waitForURL("**/sk/pouzivatelia/customer");
  await capture("account-sk");
  const before = await user();
  await admin.goto("/en/users/customer");
  await main.getByLabel("City", { exact: true }).fill("Bratislava");
  await main.getByRole("button", { name: "Save", exact: true }).click();
  const saved = main.getByRole("button", { name: "Saved", exact: true });
  await saved.waitFor();
  const after = await user();
  assert.deepEqual(JSON.parse(after.address), {
    city: "Bratislava",
    country: "sk",
  });
  assert.equal(after.cart, before.cart);
  assert.equal(after.emailVerified, before.emailVerified);
  await main.getByRole("checkbox", { name: "Photographer" }).uncheck();
  admin.once("dialog", (dialog) => dialog.accept());
  await main.getByRole("button", { name: "Save", exact: true }).click();
  await saved.waitFor();
  await main.locator('[name="email"]').fill("maya@example.invalid");
  admin.once("dialog", (dialog) => dialog.accept());
  await main.getByRole("button", { name: "Save", exact: true }).click();
  await saved.waitFor();
  assert.equal((await user()).emailVerified, null);
  await db
    .prepare(
      "UPDATE user SET updated=strftime('%Y-%m-%dT%H:%M:%fZ','now','+1 second'), name='Maya' WHERE id='customer'",
    )
    .run();
  await main.getByLabel("City", { exact: true }).fill("Nitra");
  await main.getByRole("button", { name: "Save", exact: true }).click();
  await main.getByRole("alert").waitFor();
  assert.equal((await user()).name, "Maya");
  await admin.emulateMedia({ colorScheme: "dark" });
  await admin.goto("/en/users");
  await main
    .getByRole("row")
    .filter({ hasText: "guest@example.invalid" })
    .waitFor();
  await capture("users-dark");
  await search.fill("guest@");
  await remove.click();
  await modal.getByRole("button", { name: "Delete" }).click();
  await modal.waitFor({ state: "hidden" });
  assert.equal(
    await db.prepare("SELECT count(*) FROM user").first("count(*)"),
    2,
  );
  await customer.goto("/en/users/admin");
  assert.equal(await customer.locator('input[name="roles"]').count(), 0);
  assert.deepEqual(errors, []);
});

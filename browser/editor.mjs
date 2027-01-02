import { assignRole } from "./role-fixture.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium } from "playwright";
import { unzipSync } from "fflate";
import { leaveFiles } from "./files.mjs";
import { startShop } from "./local.mjs";

async function upload(page, names) {
  const input = page.locator('main input[type="file"]');
  await input.evaluate((target, names) => {
    const files = new DataTransfer();
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    for (const [index, name] of names.entries()) {
      canvas.width =
        name === "wide.jpg" ? 1600 : name === "portrait.jpg" ? 1000 : 480;
      canvas.height =
        name === "wide.jpg" ? 1200 : name === "portrait.jpg" ? 1500 : 320;
      ctx.fillStyle = ["#764836", "#44858f", "#448523"][index % 3];
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = "#fc9";
      ctx.fillRect(90, 65, 35, 80);
      const data = atob(canvas.toDataURL("image/jpeg").split(",")[1]);
      const type = name.endsWith(".txt") ? "text/plain" : "image/jpeg";
      files.items.add(
        new File([Uint8Array.from(data, (c) => c.charCodeAt(0))], name, {
          type,
        }),
      );
    }
    target.files = files.files;
    target.dispatchEvent(new Event("change", { bubbles: true }));
  }, names);
  if (await page.locator("main #settings, main #photos").count()) return;
  await leaveFiles(page);
}

async function setup(t, options) {
  const shop = await startShop(options);
  t.after(shop.close);
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
  page.setDefaultTimeout(20000);
  await page.route("**/*", (route) =>
    new URL(route.request().url()).origin === shop.origin
      ? route.continue()
      : route.abort(),
  );
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  t.after(() => assert.deepEqual(errors, []));
  const read = async () =>
    JSON.parse(
      await shop.db
        .prepare(
          "select content from \"guest-cart\" where json_array_length(content, '$.items') > 0",
        )
        .first("content"),
    ).items[0];
  return { ...shop, page, read, browser };
}

// Every photo with its copies waits behind one button.
const showPhotos = (main) =>
  main
    .getByRole("button", { name: /^(Edit photos|Upraviť fotky)$/ })
    .last()
    .click();
const hidePhotos = async (main) => {
  await main.getByRole("button", { name: /^(Done|Hotovo)$/ }).click();
  await main.locator("#settings").waitFor();
};

for (const locale of ["en", "sk"]) {
  const en = locale === "en";
  test(
    locale + " photo counts survive edits, price changes, a reload and the bag",
    async (t) => {
      const { page, origin, read } = await setup(t);
      const path = en
        ? "/en/order"
        : "/sk/objednavka/polozka/" + crypto.randomUUID() + "?productId=sample";
      await page.goto(origin + path);
      const main = page.locator("main");
      assert.equal(await main.locator('input[type="email"]').count(), 0);
      await upload(page, ["one.jpg", "two.jpg"]);
      const field = (name) =>
        main.getByRole("textbox", { name: new RegExp(name) });
      const ready = main.getByRole("button", {
        name: en ? "Continue" : "Pokračovať",
        disabled: false,
      });
      await ready.waitFor();
      await showPhotos(main);
      await field("one.jpg").fill("2");
      await field("two.jpg").fill("3");
      await main.getByText(en ? "5 prints" : "5 výtlačkov").waitFor();
      await field("one.jpg").fill("4");
      await main.getByText(en ? "7 prints" : "7 výtlačkov").waitFor();
      // Saving keeps the photo view's address, so a reload stays there.
      assert.equal(new URL(page.url()).hash, "#photos");
      // The browser's own Back closes the photos too.
      await page.goBack();
      await ready.waitFor();
      const line = await read();
      assert.equal(line.price, 14);
      assert.deepEqual(
        line.files.items.map((file) => file.name),
        ["one.jpg", "two.jpg"],
      );
      assert.equal(line.uploadOrder, undefined);
      await page.reload();
      await ready.waitFor();
      await showPhotos(main);
      assert.equal(await field("one.jpg").inputValue(), "4");
      assert.equal(await field("two.jpg").inputValue(), "3");
      await hidePhotos(main);
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      );
      await ready.click();
      await main.getByText(en ? "4 copies" : "4 kópie").waitFor();
      await main.getByText(en ? "3 copies" : "3 kópie").waitFor();
      await main
        .getByText(en ? "7 prints" : "7 výtlačkov", { exact: true })
        .or(main.getByText(/10 × 15 cm · 7/))
        .first()
        .waitFor();
      await main
        .getByRole("link", { name: en ? "Edit item" : "Upraviť položku" })
        .click();
      await upload(page, ["three.jpg", "four.jpg", "five.jpg"]);
      await main.getByText(en ? "10 prints" : "10 výtlačkov").waitFor();
      await ready.click();
      const more = main
        .locator("summary")
        .filter({ hasText: en ? "Show 1 more" : "Zobraziť ďalšiu" });
      await more.click();
      assert.equal(await main.getByText(/\.jpg$/).count(), 5);
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      );
      assert.equal((await read()).price, 20);
    },
  );
}

test("retry interrupted bytes and lost acknowledgements without a duplicate", async (t) => {
  const { page, origin, read, mf } = await setup(t);
  await page.goto(origin + "/en/order");
  let puts = 0,
    acknowledgements = 0;
  await page.route("**/api/s3/single-part?*", async (route) => {
    if (++puts <= 2) return route.abort();
    return route.continue();
  });
  await page.route("**/en/order", async (route) => {
    const request = route.request();
    if (
      request.headers()["next-action"] &&
      request.postData()?.includes("s3Key") &&
      ++acknowledgements <= 2
    ) {
      await route.fetch();
      return route.abort();
    }
    return route.continue();
  });
  await upload(page, ["one.jpg", "bad.txt"]);
  const main = page.locator("main");
  await main.getByText("Unsupported file type.").waitFor();
  await main.getByText("1 print", { exact: true }).waitFor();
  assert.equal(puts, 3);
  assert.equal(acknowledgements, 3);
  assert.equal((await read()).files.items.length, 1);
  assert.equal((await read()).pendingUploads?.length ?? 0, 0);
  assert.equal(
    (await (await mf.getR2Bucket("PHOTOS")).list({ prefix: "original/" }))
      .objects.length,
    1,
  );
  // A file we can't print is explained, but the good photo can go ahead.
  await main.getByText("bad.txt").waitFor();
  const proceed = main.getByRole("button", {
    name: "Continue",
    disabled: false,
  });
  await proceed.waitFor();
  await main.getByRole("button", { name: "Close", exact: true }).click();
  assert.equal(await main.getByText("bad.txt").count(), 0);
  await page.reload();
  await proceed.waitFor();
  assert.equal((await read()).price, 2);
});

test("a lost PUT reply reuses one original even after manual retry", async (t) => {
  const { page, origin, read, mf } = await setup(t);
  await page.goto(origin + "/en/order");
  let puts = 0;
  const targets = new Set();
  await page.route("**/api/s3/single-part?*", async (route) => {
    targets.add(route.request().url());
    if (++puts === 1) await route.fetch();
    if (puts <= 3) return route.abort();
    return route.continue();
  });
  await upload(page, ["first.jpg"]);
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await page.getByText("1 print", { exact: true }).waitFor();
  assert.equal(puts, 4);
  assert.equal(targets.size, 1);
  assert.equal((await read()).files.items.length, 1);
  assert.equal(
    (await (await mf.getR2Bucket("PHOTOS")).list({ prefix: "original/" }))
      .objects.length,
    1,
  );
});

test("many photos can be narrowed down to the ones that need a look", async (t) => {
  const { page, origin } = await setup(t);
  await page.goto(origin + "/en/order");
  const main = page.locator("main");
  await upload(page, [
    "one.jpg",
    "two.jpg",
    "three.jpg",
    "four.jpg",
    "five.jpg",
    "wide.jpg",
    "portrait.jpg",
  ]);
  await main.getByText("7 photos", { exact: true }).waitFor();
  await showPhotos(main);
  const filter = main.getByRole("group", { name: "Show photos:" });
  await filter.getByRole("button", { name: "Cropped (1)" }).click();
  assert.equal(await main.locator("#photos li").count(), 1);
  await main.getByRole("button", { name: /Open wide.jpg/ }).waitFor();
  await filter.getByRole("button", { name: "All (7)" }).click();
  assert.equal(await main.locator("#photos li").count(), 7);
});

for (const locale of ["en", "sk"]) {
  const en = locale === "en";
  test(
    locale + " inspect sharpness and centered crop by original, then resize",
    async (t) => {
      const { page, origin, read, db } = await setup(t);
      await db
        .prepare(
          `update product set size='{"options":[{"dimensions":[100,150],"common":true},{"dimensions":[200,300]}]}' where id='sample'`,
        )
        .run();
      await page.goto(origin + (en ? "/en/order" : "/sk/objednavka"));
      await upload(page, ["one.jpg", "wide.jpg", "portrait.jpg"]);
      const main = page.locator("main");
      const soft = main.getByRole("button", {
        name: en ? /May look blurry/ : /Môže byť neostrá/,
      });
      await main
        .getByText(en ? "1 photo may look blurry" : "1 fotka môže byť neostrá")
        .waitFor();
      await showPhotos(main);
      await soft.waitFor();
      await main.getByRole("textbox", { name: /one.jpg/ }).fill("4");
      await main.getByText(en ? "6 prints" : "6 výtlačkov").waitFor();
      assert.equal(await soft.count(), 1);
      await main
        .getByText(en ? /1 photo will lose its edges/ : /1 fotke sa pri tlači/)
        .waitFor();
      // Three photos are easy to look through without a filter.
      assert.equal(await main.locator("#photo-filter").count(), 0);
      await main
        .getByRole("button", {
          name: en ? "Open wide.jpg" : "Otvoriť wide.jpg",
        })
        .click();
      const dialog = page.getByRole("dialog");
      // The photo opens ready to crop: centred, in the shape of the print.
      const slider = dialog.getByRole("slider");
      await slider.waitFor();
      assert.equal(await slider.inputValue(), "50");
      const [top, bottom] = (await slider.getAttribute("aria-valuetext")).match(
        /\d+[.,]?\d*/g,
      );
      assert.equal(top, bottom);
      assert.ok(parseFloat(top.replace(",", ".")) > 0);
      await dialog.locator("img").evaluate((image) => image.decode());
      const geometry = await dialog.locator("img").evaluate((image) => {
        const area = image.parentElement.getBoundingClientRect();
        return {
          print: area.width / area.height,
          image: image.naturalWidth / image.naturalHeight,
        };
      });
      assert.ok(Math.abs(geometry.print - 1.5) < 0.005);
      assert.ok(Math.abs(geometry.image - 4 / 3) < 0.005);
      await dialog
        .getByRole("button", { name: en ? "Cancel" : "Zrušiť" })
        .click();
      await hidePhotos(main);
      await main.getByRole("radio", { name: "20 × 30 cm" }).click();
      await showPhotos(main);
      await soft.nth(2).waitFor();
      await main
        .getByRole("button", {
          name: en ? "Open portrait.jpg" : "Otvoriť portrait.jpg",
        })
        .click();
      await dialog.getByText(/10 × 15 cm/).waitFor();
      await dialog
        .getByRole("button", {
          name: en ? "Keep this size" : "Ponechať rozmer",
        })
        .click();
      await soft.nth(1).waitFor();
      await soft.nth(2).waitFor({ state: "detached" });
      await page.reload();
      await soft.nth(1).waitFor();
      await soft.nth(2).waitFor({ state: "detached" });
      await hidePhotos(main);
      await main.getByRole("radio", { name: "10 × 15 cm" }).click();
      await showPhotos(main);
      await soft.nth(1).waitFor({ state: "detached" });
      await soft.waitFor();
      const item = await read();
      assert.equal(
        item.files.items.find((file) => file.name === "one.jpg").pieces,
        4,
      );
      assert.equal(item.price, 12);
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      );
    },
  );
}

test("apply batch counts explicitly, keep overrides on new uploads and recover an unavailable product", async (t) => {
  const { page, origin, read, db } = await setup(t);
  await page.goto(origin + "/en/order");
  const main = page.locator("main");
  await upload(page, ["a.jpg", "b.jpg"]);
  await main.getByText("2 prints", { exact: true }).waitFor();
  await showPhotos(main);
  await main
    .getByRole("button", { name: "Same quantity for all photos" })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "Copies per photo" }).fill("2");
  await dialog.getByText("€8.00").waitFor();
  assert.equal((await read()).price, 4);
  await dialog.getByRole("button", { name: "Apply to all" }).click();
  await main.getByText("4 prints", { exact: true }).waitFor();
  await main.getByRole("textbox", { name: "Copies of b.jpg" }).fill("3");
  await main.getByText("5 prints", { exact: true }).waitFor();
  await upload(page, ["c.jpg"]);
  await main.getByText("6 prints", { exact: true }).waitFor();
  await main.getByRole("button", { name: "Remove a.jpg", exact: true }).click();
  await main.getByText("4 prints", { exact: true }).waitFor();
  const line = await read();
  assert.deepEqual(
    line.files.items.map(({ name, pieces }) => [name, pieces]),
    [
      ["b.jpg", 3],
      ["c.jpg", 1],
    ],
  );
  await db.prepare("UPDATE product SET status='draft' WHERE id='sample'").run();
  await page.reload();
  await main.getByText("Ordering is currently unavailable.").waitFor();
  assert.equal(await main.locator('input[type="file"]').count(), 0);
  await db
    .prepare("UPDATE product SET status='active' WHERE id='sample'")
    .run();
  await page.reload();
  await main.getByText("4 prints", { exact: true }).waitFor();
  assert.deepEqual(await read(), line);
});

async function mixedSizes(t, locale) {
  const shop = await setup(t, { checkout: true });
  const { page, db, origin } = shop;
  const en = locale === "en";
  await db
    .prepare(
      `UPDATE product SET
    size='{"options":[{"dimensions":[100,150],"common":true},{"dimensions":[200,200]}]}',
    pricing='{"formula":"files.totalPieces * size.width / 100"}'
    WHERE id='sample'`,
    )
    .run();
  await page.goto(origin + (en ? "/en/order" : "/sk/objednavka"));
  const main = page.locator("main");
  const dialog = page.getByRole("dialog");
  const mix = main.getByRole("button", {
    name: en ? "Another size for some photos" : "Iný rozmer pre niektoré fotky",
    disabled: false,
  });
  const update = dialog.getByRole("button", {
    name: en ? /Update bag/ : /Upraviť košík/,
    disabled: false,
  });
  const edit = main.getByRole("link", {
    name: en ? "Edit item" : "Upraviť položku",
  });
  const choose = async (names, extra = false) => {
    await main
      .locator("summary", { hasText: en ? "More options" : "Ďalšie možnosti" })
      .click();
    await mix.click();
    assert.equal(await dialog.getByRole("combobox").inputValue(), "200x200");
    if (extra)
      await dialog
        .getByRole("radio", {
          name: en ? /Keep this size/ : /Pridať jednu kópiu/,
        })
        .check();
    for (const name of names)
      await dialog.getByRole("checkbox", { name: new RegExp(name) }).check();
    await update.waitFor();
    assert.ok(
      await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    );
  };
  return { ...shop, main, dialog, edit, update, choose };
}

test("ten originals give eight small prints and three large prints through sign-in, checkout and production", async (t) => {
  const {
    page,
    main,
    dialog,
    choose,
    update,
    edit,
    db,
    mf,
    origin,
    mail,
    browser,
  } = await mixedSizes(t, "en");
  await upload(page, [
    "one.jpg",
    "two.jpg",
    "portrait.jpg",
    ...Array.from({ length: 7 }, (_, i) => `photo-${i}.jpg`),
  ]);
  await main.getByText("10 prints", { exact: true }).waitFor();
  await choose(["one.jpg", "two.jpg"]);
  assert.match(await update.innerText(), /\+€2\.00/);
  await update.click();
  const small = main.getByText("10 × 15 cm · 8 prints");
  await small.waitFor();
  await main.getByText("20 × 20 cm · 2 prints").waitFor();
  await edit.first().click();
  await choose(["portrait.jpg"], true);
  await dialog.getByText("May look blurry · May crop edges").waitFor();
  assert.match(await update.innerText(), /\+€2\.00/);
  await update.click();
  const large = main.getByText("20 × 20 cm · 3 prints");
  await large.waitFor();
  await page.reload();
  await small.waitFor();
  await large.waitFor();
  assert.equal(
    (await (await mf.getR2Bucket("PHOTOS")).list({ prefix: "original/" }))
      .objects.length,
    10,
  );
  await edit.last().click();
  await showPhotos(main);
  await main.getByRole("button", { name: "Open portrait.jpg" }).click();
  await dialog.getByRole("slider").waitFor();
  await dialog.getByRole("slider").press("End");
  await dialog.getByRole("button", { name: "Save crop" }).click();
  await dialog.getByText(/cut off the top and 0 cm off the bottom/).waitFor();
  await dialog.getByRole("button", { name: "Close" }).click();
  await main.getByRole("button", { name: /Files/ }).click();
  await main.getByRole("link", { name: "Sign in", exact: true }).click();
  await main.locator("input[type=email]").fill("prints@example.invalid");
  const submit = main.locator(
    "form:has(input:not([type=hidden])) button[type=submit]",
  );
  await submit.click();
  const token = main.locator("input[name=token]");
  await token.waitFor();
  await token.fill(
    mail
      .at(-1)
      .text.match(/\b[A-Z0-9]{4}-[A-Z0-9]{4}\b/)[0]
      .replace("-", ""),
  );
  await submit.click();
  await small.waitFor();
  await large.waitFor();
  const form = main
    .locator("form")
    .filter({ has: page.locator("input[name=phone]") });
  await form.locator("input[name=phone]").fill("+421 900 000 000");
  await form.locator("input[value=zbox]").check();
  await form.locator("select[name=point]").selectOption("Z001");
  await main.getByRole("button", { name: "Review order" }).click();
  await main.getByRole("checkbox").check();
  await main
    .getByRole("button", { name: "Order with obligation to pay" })
    .click();
  await page.waitForURL(/\/en\/receipt\//);
  await page.reload();
  assert.equal(await main.getByText("portrait.jpg × 1").count(), 2);
  const { id, total, snapshot } = await db
    .prepare('select id,total,snapshot from "order"')
    .first();
  const { lines } = JSON.parse(snapshot);
  assert.deepEqual(
    lines.map((line) => [line.quantity, line.cents]),
    [
      [8, 800],
      [3, 600],
    ],
  );
  assert.equal(total, 1650);
  assert.equal(
    new Set(
      lines.flatMap((line) => line.item.files.items.map((file) => file.s3Key)),
    ).size,
    10,
  );
  const admin = await browser.newContext({ baseURL: origin });
  const session = crypto.randomUUID();
  await db
    .prepare(
      "INSERT INTO user(id,email,emailVerified) VALUES('admin','staff@example.invalid',?)",
    )
    .bind(Date.now())
    .run();
  await assignRole(db, "admin", "admin");
  await db
    .prepare(
      "INSERT INTO session(sessionToken,userId,expires) VALUES(?,'admin',?)",
    )
    .bind(session, Date.now() + 300000)
    .run();
  await admin.addCookies([
    { name: "authjs.session-token", value: session, url: origin },
  ]);
  const archive = await admin.request.get(
    "/api/staff/orders/" + id + "?archive=1",
  );
  assert.equal(archive.status(), 200);
  const entries = unzipSync(await archive.body());
  const manifest = new TextDecoder().decode(entries["Pixea.txt"]);
  assert.match(manifest, /100 × 150 mm[\s\S]*1\/1-1x-portrait.jpg/);
  assert.match(manifest, /200 × 200 mm[\s\S]*2\/3-1x-portrait.jpg/);
  assert.match(
    manifest,
    /2\/3-1x-portrait.jpg\s+Crop from left 0 px, top 500 px · print area 1000 × 1000 px/,
  );
  assert.equal(manifest.match(/Crop from left/g).length, 1);
  assert.ok(entries["1/1-1x-portrait.jpg"].length);
  assert.deepEqual(
    entries["1/1-1x-portrait.jpg"],
    entries["2/3-1x-portrait.jpg"],
  );
});

test("Slovak size changes retain existing copies, combine duplicates, and reject a changed price", async (t) => {
  const { page, main, dialog, choose, update, edit, db } = await mixedSizes(
    t,
    "sk",
  );
  await upload(page, ["first.jpg"]);
  await main.getByRole("textbox", { name: /first.jpg/ }).fill("4");
  await main.getByText("4 výtlačky", { exact: true }).waitFor();
  await choose(["first.jpg"], true);
  await dialog.getByText("10 × 15 cm · 4 kópie").waitFor();
  assert.match(await update.innerText(), /\+2,00/);
  await update.click();
  await main.getByText("10 × 15 cm · 4 výtlačky").waitFor();
  await main.getByText("20 × 20 cm · 1 výtlačok").waitFor();
  await edit.first().click();
  await choose(["first.jpg"]);
  assert.match(await update.innerText(), /\+4,00/);
  await db
    .prepare(
      `UPDATE product SET pricing='{"formula":"files.totalPieces * size.width / 50"}'`,
    )
    .run();
  await update.click();
  await dialog.getByRole("alert").waitFor();
  await page.reload();
  await choose(["first.jpg"]);
  assert.match(await update.innerText(), /\+8,00/);
  await update.click();
  await main.getByText("20 × 20 cm · 5 výtlačkov").waitFor();
  assert.equal(await edit.count(), 1);
  assert.equal(await main.getByText("first.jpg", { exact: true }).count(), 1);
  // Phones show the photo list again on the last step.
  await main.getByText("5 kópií").waitFor({ state: "attached" });
});

test("size groups keep finishes separate and a lost acknowledgement cannot duplicate the extra print", async (t) => {
  const { page, main, dialog, choose, update, edit, db } = await mixedSizes(
    t,
    "en",
  );
  const finish = {
    type: "radio-card",
    id: "finish",
    name: { en: "Finish", sk: "Povrch" },
    default: "matte",
    required: true,
    options: ["Matte", "Gloss"].map((label) => ({
      id: label.toLowerCase(),
      name: { en: label, sk: label },
      price: { type: "fixed", cost: 0, margin: 0 },
    })),
  };
  await db
    .prepare("UPDATE product SET configuration=? WHERE id='sample'")
    .bind(JSON.stringify([finish]))
    .run();
  await page.reload();
  await upload(page, ["one.jpg", "two.jpg"]);
  await main.getByText("2 prints", { exact: true }).waitFor();
  await choose(["one.jpg"]);
  await update.click();
  await edit.first().click();
  await main.getByRole("radio", { name: "Gloss" }).click();
  await choose(["two.jpg"], true);
  let interrupted = false;
  await page.route("**/en/order/item/**", async (route) => {
    if (!interrupted && route.request().postData()?.includes('"photos"')) {
      const response = await route.fetch();
      assert.equal(response.status(), 200);
      interrupted = true;
      return route.abort("connectionreset");
    }
    return route.fallback();
  });
  await update.click();
  await dialog.getByRole("alert").waitFor();
  assert.ok(interrupted);
  await dialog.getByRole("checkbox", { name: /two.jpg/ }).uncheck();
  await dialog.getByRole("checkbox", { name: /two.jpg/ }).check();
  await dialog.getByRole("alert").waitFor();
  await dialog.getByRole("link", { name: "View bag" }).click();
  await edit.first().waitFor();
  assert.equal(await edit.count(), 3);
  assert.equal(await main.getByText("Finish · Matte").count(), 1);
  assert.equal(await main.getByText("Finish · Gloss").count(), 2);
  const items = JSON.parse(
    await db
      .prepare(
        `select content from "guest-cart" where json_array_length(content,'$.items')>0`,
      )
      .first("content"),
  ).items;
  assert.deepEqual(
    items.map((item) => [
      item.size.dimensions[0],
      item.configuration[0].value,
      item.files.items[0].pieces,
      item.price,
    ]),
    [
      [100, "gloss", 1, 1],
      [200, "matte", 1, 2],
      [200, "gloss", 1, 2],
    ],
  );
});

test("the keyboard reaches the photos and changes copies on a narrow phone", async (t) => {
  const { page, origin, read } = await setup(t);
  await page.setViewportSize({ width: 320, height: 705 });
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.route(/family\.jpg(?:[&?]|$)/, (route) => route.abort());
  await page.goto(origin + "/en/order");
  const main = page.locator("main");
  await page.waitForLoadState("networkidle");
  const chooser = page.waitForEvent("filechooser");
  await main.locator('input[type="file"]').press("Enter");
  await (await chooser).setFiles([]);
  await upload(page, ["one.jpg", "two.jpg", "three.jpg", "four.jpg"]);
  // One view at a time, and the focus follows it.
  const focused = () => page.evaluate(() => document.activeElement.innerText);
  await main.getByText("4 photos", { exact: true }).waitFor();
  assert.equal(await main.getByRole("textbox").count(), 0);
  await main.getByRole("button", { name: "Edit photos" }).press("Enter");
  await main.getByRole("heading", { name: "Edit your photos" }).waitFor();
  await main.getByText("4 photos", { exact: true }).waitFor();
  assert.equal(await focused(), "Edit your photos");
  await main.getByRole("button", { name: "Done" }).press("Enter");
  await main.locator("#settings").waitFor();
  assert.equal(await focused(), "Print settings");
  await main.getByRole("button", { name: "Edit photos" }).press("Enter");
  const copies = main.getByRole("textbox", { name: "Copies of one.jpg" });
  await copies.press("ArrowUp");
  await main.getByText("5 prints", { exact: true }).waitFor();
  await copies.press("Enter");
  assert.equal((await read()).files.items[0].pieces, 2);
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  );
});

for (const locale of ["sk", "en"]) {
  const en = locale === "en";
  test(
    locale +
      " preview and undo bulk quantities and resize only the low-resolution original",
    async (t) => {
      const { page, origin, read, db } = await setup(t, { checkout: true });
      await page.setViewportSize(
        en ? { width: 1280, height: 940 } : { width: 390, height: 844 },
      );
      await page.emulateMedia({ reducedMotion: "reduce" });
      const capture = async (name) => {
        if (!process.env.PIXEA_REVIEW_EVIDENCE) return;
        await page.evaluate(() => document.fonts.ready);
        await page.screenshot({
          path: "docs/ux/review/02/" + locale + "-" + name + ".png",
          animations: "disabled",
        });
      };
      await db
        .prepare(
          `UPDATE product SET size='{"options":[{"dimensions":[100,150],"common":true},{"dimensions":[200,300]},{"dimensions":[100,100]},{"dimensions":[200,200]}]}',pricing='{"formula":"files.totalPieces * size.width / 50"}' WHERE id='sample'`,
        )
        .run();
      await page.goto(origin + (en ? "/en/order" : "/sk/objednavka"));
      const main = page.locator("main"),
        dialog = page.getByRole("dialog");
      const button = (target, name) =>
        target.getByRole("button", { name, disabled: false });
      const ready = button(main, en ? "Continue" : "Pokračovať");
      await main
        .locator("input[type=file]")
        .setInputFiles([
          "public/design/butterfly.jpg",
          "public/products/canvas.jpg",
        ]);
      await leaveFiles(page);
      await ready.waitFor();
      assert.doesNotMatch(await main.innerText(), /sharp|ostrá|PPI/i);
      await showPhotos(main);
      await main.getByRole("textbox", { name: /butterfly.jpg/ }).fill("4");
      await main.getByRole("textbox", { name: /canvas.jpg/ }).fill("3");
      await main
        .getByText(en ? "7 prints" : "7 výtlačkov", { exact: true })
        .waitFor();
      await page.evaluate(() => window.scrollTo(0, 0));
      await capture("editor");
      const batch = button(
        main,
        en ? "Same quantity for all photos" : "Rovnaký počet pre všetky fotky",
      );
      const undo = button(main, en ? "Undo" : "Vrátiť späť");
      const apply = button(dialog, en ? "Apply to all" : "Použiť na všetky");
      await batch.click();
      assert.equal(await dialog.locator("[aria-pressed=true]").count(), 0);
      await button(dialog, "2").click();
      await apply.waitFor();
      await dialog
        .getByText(en ? "4 prints" : "4 výtlačky", { exact: true })
        .waitFor();
      assert.deepEqual(
        (await read()).files.items.map((f) => f.pieces),
        [4, 3],
      );
      await capture("copies");
      await button(dialog, en ? "Cancel" : "Zrušiť").click();
      await batch.click();
      await button(dialog, "2").click();
      await apply.click();
      await undo.waitFor();
      assert.deepEqual(
        (await read()).files.items.map((f) => f.pieces),
        [2, 2],
      );
      await undo.click();
      await main
        .getByText(en ? "7 prints" : "7 výtlačkov", { exact: true })
        .waitFor();
      assert.deepEqual(
        (await read()).files.items.map((f) => f.pieces),
        [4, 3],
      );
      await hidePhotos(main);
      await main.getByRole("radio", { name: "10 × 10 cm" }).click();
      await main
        .getByRole("radio", { name: "10 × 10 cm", checked: true })
        .waitFor();
      await showPhotos(main);
      const openPhoto = button(
        main,
        en ? /Open butterfly.jpg/ : /Otvoriť butterfly.jpg/,
      );
      const saveCrop = button(dialog, en ? "Save crop" : "Uložiť orez");
      const close = button(dialog, en ? "Close" : "Zavrieť");
      const slider = dialog.getByRole("slider");
      await openPhoto.click();
      await slider.waitFor();
      await dialog.locator("img").evaluate((img) => img.decode());
      assert.doesNotMatch(await dialog.innerText(), /PPI|ostrá|sharp/i);
      if (process.env.PIXEA_REVIEW_EVIDENCE)
        await dialog.screenshot({
          path: "docs/ux/review/02/" + locale + "-crop.png",
          animations: "disabled",
        });
      await slider.press("End");
      await button(dialog, en ? "Center" : "Na stred").click();
      assert.equal(await slider.inputValue(), "50");
      await slider.press("Home");
      await button(dialog, en ? "Cancel" : "Zrušiť").click();
      assert.equal((await read()).files.items[0].crop, undefined);
      await openPhoto.click();
      await slider.waitFor();
      const img = dialog.locator("img");
      await img.evaluate((img) => img.decode());
      const box = await img.boundingBox();
      await page.mouse.move(box.x + box.width * 0.65, box.y + box.height * 0.5);
      await page.mouse.down();
      await page.mouse.move(
        box.x + box.width * 0.48,
        box.y + box.height * 0.5,
        { steps: 10 },
      );
      await page.mouse.up();
      const offset = Number(await slider.inputValue());
      assert.ok(offset > 80 && offset < 90);
      await capture("reposition");
      await saveCrop.click();
      await close.waitFor();
      const cropped = (await read()).files.items[0];
      assert.deepEqual(cropped.crop, { x: offset, y: 50 });
      await close.click();
      await page.reload();
      await openPhoto.click();
      await slider.waitFor();
      assert.equal(Number(await slider.inputValue()), offset);
      await button(dialog, en ? "Cancel" : "Zrušiť").click();
      await hidePhotos(main);
      await main.getByRole("radio", { name: "10 × 15 cm" }).click();
      await main
        .getByRole("radio", { name: "10 × 15 cm", checked: true })
        .waitFor();
      await main
        .locator("summary", {
          hasText: en ? "More options" : "Ďalšie možnosti",
        })
        .click();
      await button(
        main,
        en ? "Another size for some photos" : "Iný rozmer pre niektoré fotky",
      ).click();
      await dialog.getByRole("combobox").selectOption("200x200");
      await dialog.getByRole("checkbox", { name: /butterfly.jpg/ }).check();
      await button(dialog, en ? /Update bag/ : /Upraviť košík/).waitFor();
      assert.ok(await dialog.getByRole("radio").first().isChecked());
      await capture("sizes");
      await button(dialog, en ? "Cancel" : "Zrušiť").click();
      await main.getByRole("radio", { name: "20 × 20 cm" }).click();
      await main
        .getByRole("radio", { name: "20 × 20 cm", checked: true })
        .waitFor();
      await showPhotos(main);
      await button(
        main,
        en ? /Open butterfly.jpg/ : /Otvoriť butterfly.jpg/,
      ).click();
      const change = button(dialog, /10 × 10 cm/);
      await change.waitFor();
      await dialog.getByText(en ? "€20.00" : /20,00/).waitFor();
      assert.doesNotMatch(await dialog.innerText(), /10 × 15 cm/);
      await dialog.locator("img").evaluate((img) => img.decode());
      await capture("resolution");
      await change.click();
      await main
        .getByText(en ? "20 × 20 cm · 3 prints" : "20 × 20 cm · 3 výtlačky")
        .waitFor();
      await main
        .getByText(en ? "10 × 10 cm · 4 prints" : "10 × 10 cm · 4 výtlačky")
        .waitFor();
      await capture("bag");
      assert.equal(
        await main.locator('img[style*="object-position"]').count(),
        1,
      );
      await undo.click();
      await main
        .getByText(en ? "20 × 20 cm · 7 prints" : "20 × 20 cm · 7 výtlačkov")
        .waitFor();
      assert.equal((await read()).files.items[0].crop.x, offset);
      assert.deepEqual(
        (await read()).files.items.map((f) => f.pieces),
        [4, 3],
      );
    },
  );
}

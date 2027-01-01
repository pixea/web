import { assignRole } from "./role-fixture.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import { unzipSync } from "fflate";
import { cameraJpeg, checkRecord } from "../tests/photo-metadata.mjs";
import { startShop } from "./local.mjs";

async function acceptedOrder(db, mf, locale) {
  const bucket = await mf.getR2Bucket("PHOTOS");
  const stock = ["family.jpg", "products/custom.jpg", "products/photo.jpg"].map(
    (name) => readFileSync("public/" + name),
  );
  const files = [];
  for (let i = 1; i <= 100; i++) {
    const data = stock[i === 2 ? 0 : (i - 1) % 3];
    const s3Key = "private/" + crypto.randomUUID();
    const meta = { httpMetadata: { contentType: "image/jpeg" } };
    await bucket.put("original/" + s3Key, data, meta);
    const hasThumbnail = [2, 50, 98].includes(i);
    if (hasThumbnail) await bucket.put("thumbnail/" + s3Key, data, meta);
    files.push({
      id: "photo-" + i,
      name: "photo-" + i + ".jpg",
      pieces: 1,
      s3Key,
      size: data.length,
      hasThumbnail,
    });
  }
  const email = "guest@example.invalid";
  const item = {
    id: "photos",
    comment:
      locale === "en" ? "Pack the prints together." : "Fotky zabaľte spolu.",
    productId: "sample",
    size: { dimensions: [100, 150] },
    configuration: [],
    files: { pieces: 1, items: files },
    price: 27.5,
  };
  const snapshot = {
    locale,
    lines: [
      {
        item,
        name: { en: "Photo print", sk: "Fotografia" },
        options: { en: [], sk: [] },
        quantity: 100,
        perPhoto: true,
        cents: 2750,
      },
    ],
    checkout: {
      email,
      phone: "+421 900 000 000",
      delivery: "zbox",
      point: "Z001",
      payment: "transfer",
      address: { street: "", additional: "", city: "", zip: "" },
    },
    destination: "Z-BOX 01, Testovacia 1, Bratislava",
    deliveryFee: 250,
    paymentFee: 0,
    total: 3000,
  };
  await db
    .prepare(
      `UPDATE product SET pricing='{"formula":"files.totalPieces * 0.275"}'`,
    )
    .run();
  const id = crypto.randomUUID();
  await db
    .prepare(
      'INSERT INTO "order" (id,reference,email,total,snapshot,paid,settledCents) VALUES(?,?,?,?,?,1,3000)',
    )
    .bind(id, "2600012345", email, 3000, JSON.stringify(snapshot))
    .run();
  return { id, snapshot };
}

for (const locale of ["en", "sk"]) {
  const en = locale === "en";
  test(
    locale +
      " a 100-photo correction stays private, retryable and separate from the paid order",
    async (t) => {
      const { db, mf, mail, origin, close } = await startShop({
        checkout: true,
        corrections: true,
      });
      t.after(close);
      const { id, snapshot } = await acceptedOrder(db, mf, locale);
      const browser = await chromium.launch({
        executablePath: process.env.CHROMIUM_PATH,
      });
      t.after(() => browser.close());
      const errors = [];
      t.after(() => assert.deepEqual(errors, []));
      async function client(admin = false) {
        const ctx = await browser.newContext({
          baseURL: origin,
          reducedMotion: "reduce",
          viewport: admin
            ? { width: 1280, height: 940 }
            : { width: 390, height: 844 },
        });
        await ctx.route("**/*", (route) =>
          new URL(route.request().url()).origin === origin
            ? route.continue()
            : route.abort(),
        );
        if (admin) {
          const token = crypto.randomUUID();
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
            .bind(token, Date.now() + 300000)
            .run();
          await ctx.addCookies([
            { name: "authjs.session-token", value: token, url: origin },
          ]);
        }
        const page = await ctx.newPage();
        page.setDefaultTimeout(30000);
        page.on("pageerror", (err) => errors.push(err.message));
        return page;
      }
      const staff = await client(true),
        customer = await client(),
        other = await client();
      async function capture(page, name) {
        if (!process.env.CORRECTION_SHOTS) return;
        await page.mouse.move(2, 2);
        await page.evaluate(async () => {
          await document.fonts.ready;
          await Promise.all(
            [...document.querySelectorAll('main img,[role="dialog"] img')]
              .filter(
                (img) =>
                  !img.closest("details:not([open])") &&
                  img.getBoundingClientRect().width > 0 &&
                  img.getBoundingClientRect().top < innerHeight &&
                  img.getBoundingClientRect().bottom > 0,
              )
              .map((img) => {
                img.loading = "eager";
                return img.decode();
              }),
          );
        });
        assert.ok(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth + 1,
          ),
        );
        await page.screenshot({
          path:
            process.env.CORRECTION_SHOTS + "/" + name + "-" + locale + ".png",
          animations: "disabled",
          caret: "hide",
        });
      }
      const queue = en ? "/en/orders" : "/sk/objednavky";
      const opened = [];
      staff.on("request", (request) => {
        const { pathname, searchParams } = new URL(request.url());
        if (
          pathname === "/api/staff/orders/" + id &&
          searchParams.has("photo") &&
          !searchParams.has("preview")
        )
          opened.push(searchParams.get("photo"));
      });
      await staff.goto(queue + "/" + id);
      const main = staff.locator("main");
      await main
        .getByText(en ? "Request corrections" : "Požiadať o úpravy", {
          exact: true,
        })
        .click();
      const flags = main
        .locator("details")
        .filter({ hasText: en ? "Send request" : "Odoslať požiadavku" });
      await flags.getByRole("combobox").selectOption("0.1");
      await flags
        .getByRole("textbox")
        .fill(
          en
            ? "Please replace this with a sharper photo."
            : "Nahraďte túto fotku ostrejšou.",
        );
      await flags
        .getByRole("button", {
          name: en ? "Add a request" : "Pridať požiadavku",
        })
        .click();
      await flags.getByRole("combobox").last().selectOption("0.97");
      await flags
        .getByRole("textbox")
        .last()
        .fill(
          en
            ? "Is the crop around the wheel OK?"
            : "Je orez okolo kolesa v poriadku?",
        );
      await capture(staff, "desktop-01-request");
      await flags
        .getByRole("button", {
          name: en ? "Send request" : "Odoslať požiadavku",
        })
        .click();
      const waiting = en ? "Waiting for customer" : "Čaká sa na zákazníka";
      await main.getByText(waiting, { exact: true }).waitFor();
      const delivered = main
        .locator("#status")
        .getByRole("button", { name: en ? "Delivered" : "Doručená" });
      assert.equal(await delivered.count(), 0);
      assert.equal(mail.length, 1);
      await staff.goto(queue);
      await main.getByText(waiting, { exact: true }).waitFor();
      await capture(staff, "desktop-02-waiting");
      const attention = en
        ? "/en/orders/attention"
        : "/sk/objednavky/pozornost";
      await staff.goto(attention);
      await main
        .locator("p")
        .filter({ hasText: en ? "Waiting for customer" : "Čaká na zákazníka" })
        .first()
        .waitFor();
      await capture(staff, "desktop-02-attention");
      await main.locator('a[href$="#corrections"]').click();
      await staff.waitForURL(origin + queue + "/" + id + "#corrections");
      await main
        .locator("#corrections")
        .getByText(waiting, { exact: true })
        .waitFor();
      const link = new URL(
        mail[0].text.match(/https:\/\/shop.example.invalid\/[^\s]+/)[0],
      );
      await customer.goto(link.pathname + link.search + link.hash);
      const receipt = (en ? "/en/receipt/" : "/sk/potvrdenie/") + id;
      await customer.waitForURL(origin + receipt);
      const edit = customer.locator("#correction");
      await edit
        .getByRole("heading", {
          name: en ? "2 items need your attention" : "Skontrolujte 2 položky",
        })
        .waitFor();
      await capture(customer, "mobile-01-flagged");
      const file = edit.locator("img").first();
      const url = await file.getAttribute("src");
      assert.equal((await other.request.get(url)).status(), 404);
      assert.equal(
        (await other.request.put(url, { data: "no" })).status(),
        404,
      );
      await other.goto(receipt);
      assert.equal(await other.locator("#correction").count(), 0);
      assert.ok(
        !(await other.locator("main").innerText()).includes("photo-2.jpg"),
      );
      const garden = await cameraJpeg("public/products/panel.jpg");
      const upload = customer.waitForResponse(
        (r) =>
          r.url().includes("/api/corrections/") &&
          r.request().method() === "PUT",
      );
      await edit.locator('input[type="file"]').first().setInputFiles({
        name: "garden.jpg",
        mimeType: "image/jpeg",
        buffer: garden,
      });
      await edit.getByRole("button", { name: /^garden\.jpg/ }).waitFor();
      const [saved] = JSON.parse(
        await db
          .prepare("SELECT uploads FROM orderCorrection")
          .first("uploads"),
      );
      await checkRecord(saved, garden);
      const visible = await (await upload).json();
      assert.deepEqual(visible.metadata, {
        width: saved.metadata.width,
        height: saved.metadata.height,
      });
      const replacement = await edit.locator("img").first().getAttribute("src");
      assert.notEqual(replacement, url);
      assert.equal((await staff.request.get(replacement)).status(), 404);
      assert.equal((await other.request.get(replacement)).status(), 404);
      const requestId = await db
        .prepare("SELECT id FROM orderCorrection")
        .first("id");
      const malformed = {
        data: "invalid",
        headers: {
          "x-correction": requestId,
          "x-photo-name": "bad%name",
          "x-upload-id": crypto.randomUUID(),
          "content-type": "image/jpeg",
        },
      };
      assert.equal((await other.request.put(url, malformed)).status(), 404);
      assert.equal((await customer.request.put(url, malformed)).status(), 400);
      await edit.getByRole("button", { name: /^photo-98\.jpg/ }).click();
      const dialog = customer.getByRole("dialog");
      const approve = dialog.getByRole("button", {
        name: en ? "Confirm framing" : "Potvrdiť orez",
      });
      await approve.waitFor();
      assert.match(
        await dialog.innerText(),
        en ? /cm will be cut off/ : /približne .* cm/,
      );
      assert.doesNotMatch(await dialog.innerText(), /PhotoCheck\./);
      await capture(customer, "mobile-02-crop");
      await approve.click();
      const all = edit.getByText(
        en ? "All items and photos" : "Všetky položky a fotky",
        { exact: true },
      );
      await all.click();
      await edit.getByRole("searchbox").fill("photo-50.jpg");
      const count = edit.getByRole("textbox", { name: /photo-50.jpg/ });
      await count.fill("5");
      await count.blur();
      const amount = edit.getByText(en ? /31\.10/ : /31,10/);
      await amount.first().waitFor();
      await count.scrollIntoViewIfNeeded();
      await capture(customer, "mobile-03-other-edit");
      await count.fill("1");
      await amount.first().waitFor({ state: "hidden" });
      await edit
        .getByText(en ? "No change" : "Bez zmeny", { exact: true })
        .waitFor();
      assert.equal(
        (await edit.innerText()).includes(
          en ? "Copies · photo-50" : "Kópie · photo-50",
        ),
        false,
      );
      await count.fill("5");
      await all.click();
      const review = edit.getByRole("button", {
        name: en ? "Review corrections" : "Skontrolovať úpravy",
      });
      await review.click();
      const send = edit.getByRole("button", {
        name: en ? "Submit corrections" : "Odoslať úpravy",
      });
      await send.waitFor();
      await customer.evaluate(() =>
        document.querySelector("#correction").scrollIntoView(),
      );
      const difference = en ? "+€1.10" : "+1,10 €";
      const paid = en ? "Payment recorded" : "Uhradené";
      async function checkPrice(scope, change) {
        const proposal = scope
          .locator("dl")
          .filter({ hasText: en ? "Proposed total" : "Navrhovaná suma" });
        await proposal.getByText(change, { exact: true }).waitFor();
        assert.equal(
          await proposal.getByText(paid, { exact: true }).count(),
          0,
        );
        const payment = scope.locator("dl").filter({ hasText: paid });
        await payment
          .getByText(en ? "€30.00" : "30,00 €", { exact: true })
          .waitFor();
        assert.doesNotMatch(
          await scope.innerText(),
          /Remaining balance|Overpayment|Zostáva uhradiť|Preplatok/,
        );
      }
      await checkPrice(edit, difference);
      await capture(customer, "mobile-04-review");
      for (const text of [
        "garden.jpg",
        "photo-50.jpg",
        en ? "Framing approved" : "Orez je v poriadku",
      ])
        assert.ok((await edit.innerText()).includes(text));
      let lost = false;
      await customer.route(origin + receipt, async (route) => {
        if (!lost && route.request().headers()["next-action"]) {
          lost = true;
          const response = await route.fetch();
          assert.equal(response.status(), 200);
          return route.abort("connectionreset");
        }
        return route.fallback();
      });
      await send.click();
      await edit.getByRole("alert").waitFor();
      assert.ok(lost);
      await send.click();
      const submitted = en ? "Corrections submitted" : "Úpravy odoslané";
      await customer
        .locator("main summary")
        .filter({ hasText: submitted })
        .waitFor();
      await customer.evaluate(() => window.scrollTo(0, 0));
      await capture(customer, "mobile-05-submitted");
      await staff.goto(attention);
      await main
        .locator("p")
        .filter({
          hasText: en ? "Ready for staff review" : "Pripravené na kontrolu",
        })
        .first()
        .waitFor();
      await staff.goto(queue);
      await main.getByText(submitted, { exact: true }).click();
      await main.locator("summary").filter({ hasText: submitted }).waitFor();
      await checkPrice(main.locator("#corrections"), difference);
      assert.equal(await delivered.count(), 1);
      await capture(staff, "desktop-03-comparison");
      await staff.emulateMedia({ colorScheme: "dark" });
      await staff.locator("html.dark").waitFor();
      await capture(staff, "desktop-03-comparison-dark");
      await staff.emulateMedia({ colorScheme: "light" });
      assert.equal((await staff.request.get(replacement)).status(), 200);
      assert.equal((await other.request.get(replacement)).status(), 404);
      assert.equal((await customer.request.put(url, malformed)).status(), 404);
      const staffDiff = await main
        .locator("details")
        .filter({ hasText: submitted })
        .innerText();
      for (const text of [
        "garden.jpg",
        "photo-50.jpg",
        en ? "Framing approved" : "Orez je v poriadku",
        en ? "31.10" : "31,10",
      ])
        assert.ok(staffDiff.includes(text));
      const record = await db
        .prepare("SELECT response FROM orderCorrection WHERE orderId=?")
        .bind(id)
        .first("response");
      const response = JSON.parse(record);
      await checkRecord(response.snapshot.lines[0].item.files.items[1], garden);
      assert.equal(response.snapshot.total, 3110);
      assert.equal(response.snapshot.lines[0].quantity, 104);
      assert.equal(
        response.snapshot.lines[0].item.comment,
        snapshot.lines[0].item.comment,
      );
      assert.equal(
        response.snapshot.lines[0].item.files.items[1].name,
        "garden.jpg",
      );
      assert.equal(
        response.answers[1],
        en ? "Framing approved" : "Orez je v poriadku",
      );
      assert.equal(response.snapshot.lines[0].item.files.items[49].pieces, 5);
      assert.equal(response.snapshot.lines[0].item.files.items.length, 100);
      const row = await db.prepare('SELECT * FROM "order"').first();
      assert.equal(row.total, 3000);
      assert.equal(row.paid, 1);
      assert.equal(row.settledCents, 3000);
      assert.equal(row.status, "new");
      assert.deepEqual(JSON.parse(row.snapshot), snapshot);
      assert.equal(
        await db.prepare("SELECT count(*) n FROM orderCorrection").first("n"),
        1,
      );
      assert.equal(mail.length, 2);
      assert.equal(
        await db.prepare("SELECT count(*) n FROM outbox").first("n"),
        2,
      );
      await main
        .getByText(en ? "Request corrections" : "Požiadať o úpravy", {
          exact: true,
        })
        .click();
      await flags
        .getByRole("textbox")
        .fill(
          en
            ? "Please check your delivery address."
            : "Skontrolujte adresu doručenia.",
        );
      await flags
        .getByRole("button", {
          name: en ? "Send request" : "Odoslať požiadavku",
        })
        .click();
      await main.getByText(waiting, { exact: true }).waitFor();
      assert.equal(mail.length, 3);
      await customer.reload();
      await all.click();
      await edit.getByRole("searchbox").fill("photo-50.jpg");
      await edit
        .locator("#correction-item-0")
        .getByRole("button", { name: en ? "Remove" : "Odstrániť", exact: true })
        .click();
      await checkPrice(edit, en ? "-€0.27" : "-0,27 €");
      await customer.emulateMedia({ colorScheme: "dark" });
      await customer.locator("html.dark").waitFor();
      await edit
        .getByRole("heading", { name: en ? "Changes" : "Zmeny", exact: true })
        .evaluate((el) =>
          window.scrollBy(0, el.getBoundingClientRect().top - 100),
        );
      await capture(customer, "mobile-reduction-dark");
      await customer.emulateMedia({ colorScheme: "light" });
      await edit
        .getByRole("button", {
          name: en ? "Undo all changes" : "Vrátiť všetky zmeny",
        })
        .click();
      await all.click();
      await edit.locator('a[href="#correction-contact"]').click();
      await edit.locator("#correction-contact").waitFor();
      const contact = edit.locator("details").last();
      assert.equal(
        await contact.locator("input[type=email]").inputValue(),
        snapshot.checkout.email,
      );
      await contact.locator("input[type=tel]").fill("+421 901 234 567");
      await contact.getByRole("combobox").first().selectOption("courier");
      assert.ok(await contact.getByRole("combobox").last().isDisabled());
      await contact
        .getByRole("textbox", { name: en ? /Street/ : /Ulica/ })
        .fill("Testovacia 1");
      await contact
        .getByRole("textbox", { name: en ? /Postcode/ : /PSČ/ })
        .fill("811 01");
      await contact
        .getByRole("textbox", { name: en ? /City/ : /Mesto/ })
        .fill("Bratislava");
      await edit.getByText(en ? "Delivery fee" : "Cena doručenia").waitFor();
      await contact.evaluate((el) =>
        window.scrollBy(0, el.getBoundingClientRect().top - 88),
      );
      await capture(customer, "mobile-06-contact");
      await review.click();
      await send.waitFor();
      await capture(customer, "mobile-07-delivery");
      await send.click();
      await customer
        .locator("main summary")
        .filter({ hasText: submitted })
        .nth(1)
        .waitFor();
      await staff.reload();
      await main
        .locator("summary")
        .filter({ hasText: submitted })
        .nth(1)
        .waitFor();
      await staff.evaluate(() => window.scrollTo(0, 0));
      await capture(staff, "desktop-04-history");
      const history = await db
        .prepare("SELECT response FROM orderCorrection ORDER BY version")
        .all();
      assert.equal(history.results.length, 2);
      assert.deepEqual(JSON.parse(history.results[0].response), response);
      const revised = JSON.parse(history.results[1].response).snapshot;
      assert.deepEqual(revised.lines, snapshot.lines);
      assert.equal(revised.checkout.phone, "+421 901 234 567");
      assert.equal(revised.checkout.delivery, "courier");
      assert.equal(revised.total, 3100);
      assert.equal(mail.length, 4);
      assert.deepEqual(await db.prepare('SELECT * FROM "order"').first(), row);

      // Changing only the comment keeps the accepted price even if the catalog changes.
      await db
        .prepare(
          `UPDATE product SET pricing='{"formula":"files.totalPieces * 99"}'`,
        )
        .run();
      await main
        .getByText(en ? "Request corrections" : "Požiadať o úpravy", {
          exact: true,
        })
        .click();
      await flags.getByRole("combobox").selectOption("0");
      await flags
        .getByRole("textbox")
        .fill(
          en ? "How should we pack these prints?" : "Ako máme fotky zabaliť?",
        );
      await flags
        .getByRole("button", {
          name: en ? "Send request" : "Odoslať požiadavku",
        })
        .click();
      await main.getByText(waiting, { exact: true }).waitFor();
      await customer.goto(receipt);
      await edit.locator('a[href="#correction-item-0"]').click();
      const comment = edit.getByRole("textbox", {
        name: en ? /Order comment/ : /Poznámka k objednávke/,
      });
      const old = snapshot.lines[0].item.comment;
      const updated = en
        ? "Pack the first two separately."
        : "Prvé dve fotky zabaľte zvlášť.";
      assert.equal(await comment.inputValue(), old);
      await comment.fill(updated);
      await edit.getByText(updated, { exact: true }).waitFor();
      await comment.fill(old);
      await edit
        .getByText(updated, { exact: true })
        .waitFor({ state: "hidden" });
      await comment.fill(updated);
      await edit.getByText(updated, { exact: true }).waitFor();
      await all.click();
      await review.click();
      await send.waitFor();
      await edit.getByText(old, { exact: true }).waitFor();
      await edit.getByText(updated, { exact: true }).waitFor();
      await customer.evaluate(() =>
        document.querySelector("#correction").scrollIntoView(),
      );
      await checkPrice(edit, en ? "No change" : "Bez zmeny");
      await capture(customer, "mobile-08-comment");
      await send.click();
      await customer
        .locator("main summary")
        .filter({ hasText: submitted })
        .nth(2)
        .waitFor();
      await staff.goto(attention);
      await main.locator('a[href$="#corrections"]').click();
      await staff.waitForURL(origin + queue + "/" + id + "#corrections");
      await main
        .locator("#corrections")
        .getByText(updated, { exact: true })
        .waitFor();
      const accepted = main.getByRole("heading", {
        name: en ? "Accepted order" : "Pôvodná objednávka",
        exact: true,
      });
      await accepted.waitFor();
      await staff.evaluate(() => window.scrollTo(0, 0));
      await checkPrice(
        main.locator("#corrections details[open]").first(),
        en ? "No change" : "Bez zmeny",
      );
      await capture(staff, "desktop-05-comment");
      assert.deepEqual(opened, []);
      await main.getByRole("button", { name: /1\.2 · photo-2\.jpg/ }).click();
      const inspect = staff.getByRole("dialog");
      await inspect.locator("img").evaluate((image) => image.decode());
      assert.match(await inspect.innerText(), /2 \/ 100/);
      assert.match(await inspect.innerText(), /photo-2\.jpg/);
      assert.doesNotMatch(await inspect.innerText(), /garden\.jpg/);
      await staff.keyboard.press("ArrowRight");
      await inspect
        .locator('img[src$="?line=0&photo=2"]')
        .evaluate((image) => image.decode());
      assert.deepEqual(opened, ["1", "2"]);
      await staff.keyboard.press("Escape");
      await inspect.waitFor({ state: "hidden" });
      await staff.setViewportSize({ width: 320, height: 844 });
      await main
        .getByRole("button", { name: /1\.100 · photo-100\.jpg/ })
        .click();
      await inspect.locator("img").evaluate((image) => image.decode());
      assert.deepEqual(opened, ["1", "2", "99"]);
      assert.ok(
        await inspect.evaluate((el) => el.scrollWidth <= el.clientWidth),
      );
      const last = inspect.getByText("100 / 100", { exact: true });
      assert.ok((await last.boundingBox()).height < 28);
      await staff.keyboard.press("Escape");
      await inspect.waitFor({ state: "hidden" });
      if (en) {
        const archive = accepted.locator("..").getByRole("link");
        const response = await staff.request.get(
          await archive.getAttribute("href"),
        );
        assert.equal(response.status(), 200);
        const entries = unzipSync(await response.body());
        assert.equal(Object.keys(entries).length, 101);
        const instructions = new TextDecoder().decode(entries["Pixea.txt"]);
        assert.ok(instructions.includes(old));
        assert.ok(!instructions.includes(updated));
        assert.ok(!instructions.includes("garden.jpg"));
        assert.match(instructions, /1\/50-1x-photo-50\.jpg\n/);
        for (const [
          index,
          file,
        ] of snapshot.lines[0].item.files.items.entries()) {
          assert.equal(
            entries[`1/${index + 1}-1x-${file.name}`].length,
            file.size,
          );
        }
        assert.deepEqual(
          Buffer.from(entries["1/2-1x-photo-2.jpg"]),
          readFileSync("public/family.jpg"),
        );
        await response.dispose();
      }
      const proposal = JSON.parse(
        await db
          .prepare("SELECT response FROM orderCorrection WHERE version=3")
          .first("response"),
      ).snapshot;
      assert.equal(proposal.total, 3000);
      assert.equal(proposal.lines[0].item.comment, updated);
      assert.deepEqual(await db.prepare('SELECT * FROM "order"').first(), row);
      assert.equal(mail.length, 6);
    },
  );
}

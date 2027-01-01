import { assignRole } from "./role-fixture.mjs";
import { leaveFiles } from "./files.mjs";
import { onlyLogo } from "../tests/letter.mjs";
import { sweep } from "../retention/storage.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { unzipSync } from "fflate";
import sharp from "sharp";
import jsQR from "jsqr";
import { decode } from "bysquare/pay";
import { chromium } from "playwright";
import { startShop } from "./local.mjs";

async function eventually(check) {
  for (let i = 0; i < 80; i++) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 125));
  }
  assert.fail("State change not observed");
}

for (const locale of ["en", "sk"]) {
  const guest = locale === "en";
  test(
    locale +
      " review, changed quote, lost receipt response and customer access",
    async (t) => {
      let reject = true;
      const { db, mf, origin, mail, close } = await startShop({
        checkout: true,
        loseMailResponse: (msg) =>
          guest && reject && !JSON.stringify(msg.to).includes("staff@"),
        rejectMail: (msg) =>
          reject && JSON.stringify(msg.to).includes("staff@"),
      });
      t.after(close);
      const browser = await chromium.launch({
        executablePath: process.env.CHROMIUM_PATH,
      });
      t.after(() => browser.close());
      async function client(role) {
        const ctx = await browser.newContext({
          baseURL: origin,
          viewport: guest
            ? { width: 1280, height: 940 }
            : { width: 390, height: 844 },
        });
        await ctx.route("**/*", (route) =>
          new URL(route.request().url()).origin === origin
            ? route.continue()
            : route.abort(),
        );
        if (role) {
          const token = crypto.randomUUID();
          await db
            .prepare(
              "INSERT INTO user(id,email,emailVerified,phone) VALUES(?,?,?,?)",
            )
            .bind(
              role,
              role + "@example.invalid",
              Date.now(),
              "+421 900 000 000",
            )
            .run();
          await assignRole(db, role, role);
          await db
            .prepare(
              "INSERT INTO session(sessionToken,userId,expires) VALUES(?,?,?)",
            )
            .bind(token, role, Date.now() + 300000)
            .run();
          await ctx.addCookies([
            { name: "authjs.session-token", value: token, url: origin },
          ]);
        }
        const page = await ctx.newPage();
        page.setDefaultTimeout(18000);
        return page;
      }
      const page = await client(guest ? null : "customer");
      if (!guest) {
        await db
          .prepare("UPDATE user SET address=? WHERE id='customer'")
          .bind(
            JSON.stringify({
              country: "sk",
              street: "Testovacia 1",
              additional: "B",
              zip: "811 01",
              city: "Bratislava",
            }),
          )
          .run();
      }
      const main = page.locator("main");
      async function viewport(name, anchor) {
        if (!process.env.CHECKOUT_SHOTS) return;
        await page.evaluate(() => document.fonts.ready);
        await anchor.evaluate((el) =>
          window.scrollBy(0, el.getBoundingClientRect().top - 98),
        );
        await page.screenshot({
          path: process.env.CHECKOUT_SHOTS + "/" + locale + "-" + name + ".png",
          animations: "disabled",
        });
      }
      async function capture(name) {
        if (!process.env.CHECKOUT_SHOTS) return;
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.evaluate(() => document.fonts.ready);
        await page.screenshot({
          path: process.env.CHECKOUT_SHOTS + "/" + locale + "-" + name + ".jpg",
          quality: 88,
          animations: "disabled",
          fullPage: true,
        });
      }
      const path = guest ? "/en/order" : "/sk/objednavka";
      await page.goto(path);
      assert.equal(
        await main.locator("#settings, textarea, select, form").count(),
        0,
      );
      await main.locator("input[type=file]").setInputFiles(
        ["public/family.jpg", "public/products/custom.jpg"].map((p, i) => ({
          name: i ? "studio.jpg" : "family.jpg",
          mimeType: "image/jpeg",
          buffer: readFileSync(p),
        })),
      );
      await leaveFiles(page);
      const proceed = main.getByRole("button", {
        name: guest ? "Continue" : "Pokračovať",
        disabled: false,
      });
      await proceed.waitFor();
      await main
        .getByRole("button", { name: guest ? "Edit photos" : "Upraviť fotky" })
        .click();
      for (const [name, value] of [
        ["family.jpg", "2"],
        ["studio.jpg", "3"],
      ])
        await main.getByRole("textbox", { name: new RegExp(name) }).fill(value);
      await main.getByText(guest ? "5 prints" : "5 výtlačkov").waitFor();
      await main.getByRole("textbox", { name: /family.jpg/ }).fill("4");
      await main.getByText(guest ? "7 prints" : "7 výtlačkov").waitFor();
      await main
        .getByRole("button", { name: guest ? "Done" : "Hotovo" })
        .click();
      await proceed.click();
      const form = main.locator("form").filter({
        has: page.locator("input[name=delivery], input[name=terms]"),
      });
      const field = (name) => form.locator(`input[name=${name}]`);
      const contact = form.getByText("Kontakt", { exact: true });
      const phone = field("phone");
      const courier = form.locator("input[value=courier]");
      const collection = form.locator("input[value=collection]");
      await courier.check();
      if (guest) {
        // Every missing field says so at once, not one after another.
        await main.getByRole("button", { name: "Review order" }).click();
        const missing = form.locator('input[aria-invalid="true"]');
        await missing.nth(4).waitFor();
        assert.deepEqual(
          await missing.evaluateAll((all) => all.map(({ name }) => name)),
          ["email", "phone", "street", "zip", "city"],
        );
        assert.equal(await form.getByRole("alert").count(), 5);
        assert.ok(
          await missing.first().evaluate((el) => el === document.activeElement),
        );
        await capture("missing");
        await field("street").fill("Testovacia 1");
        assert.equal(await missing.count(), 4);
        await form.locator("input[name=email]").fill("guest@example.invalid");
        await phone.fill("+421 900 000 000");
        await field("street").fill("Testovacia 1");
        await field("additional").fill("B");
        await collection.check();
        await form.locator("input[value=zbox]").check();
        assert.equal(await form.locator("input[value=collection]").count(), 0);
        await form.locator("select[name=point]").selectOption("Z001");
      } else {
        await collection.check();
        await form.getByText("customer@example.invalid").waitFor();
        await form.getByText("+421 900 000 000").waitFor();
        await form.getByText("Testovacia 1, B").waitFor();
        await form.getByText("811 01 Bratislava").waitFor();
        assert.equal(await form.getByRole("textbox").count(), 0);
        await viewport("saved", contact);
        const previous = page.viewportSize();
        await page.setViewportSize({ width: 1280, height: 940 });
        await capture("desktop");
        await page.setViewportSize({ width: 320, height: 740 });
        await page.emulateMedia({ colorScheme: "dark" });
        await viewport("saved-dark", contact);
        assert.ok(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        );
        await page.emulateMedia({ colorScheme: "light" });
        await page.setViewportSize(previous);
        await form
          .getByRole("button", { name: "Upraviť adresu" })
          .press("Enter");
        await form.locator("input[name=street]:focus").waitFor();
        assert.equal(await phone.count(), 0);
        await viewport("edit-address", contact);
        await field("additional").fill("3A");
        await form.locator("input[value=zbox]").check();
        await courier.check();
        assert.equal(await field("additional").inputValue(), "3A");
        await collection.check();
        await page.reload();
        await form.getByText("Testovacia 1, 3A").waitFor();
        await form.getByRole("button", { name: "Upraviť kontakt" }).click();
        await form.locator("input[name=phone]:focus").waitFor();
        assert.equal(await field("email").count(), 0);
        assert.equal(await field("street").count(), 0);
        await phone.fill("");
        await page.reload();
        await form.locator("input[name=phone]:enabled").waitFor();
        assert.equal(await phone.inputValue(), "");
        await phone.fill("+421 900 000 123");
        await form.locator("input[value=transfer]").check();
        await collection.check();
        assert.equal(await phone.inputValue(), "+421 900 000 123");
      }
      await page.reload();
      async function checkDetails() {
        if (guest) {
          await form.locator("input[name=phone]:enabled").waitFor();
          assert.equal(await phone.inputValue(), "+421 900 000 000");
        } else {
          await form.getByText("+421 900 000 123").waitFor();
          await form.getByText("Testovacia 1, 3A").waitFor();
          assert.ok(await collection.isChecked());
        }
      }
      await checkDetails();
      const review = main.getByRole("button", {
        name: guest ? "Review order" : "Skontrolovať objednávku",
      });
      if (!guest) {
        const previous = page.viewportSize();
        await page.setViewportSize({ width: 320, height: 680 });
        const logo = page.locator("header img:visible").first();
        assert.ok((await logo.boundingBox()).width >= 32);
        assert.ok(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        );
        await capture("narrow");
        await page.setViewportSize(previous);
      }
      await capture("details");
      const remove = main.getByRole("button", {
        name: guest ? "Remove item" : "Odstrániť položku",
      });
      await remove.click();
      await page.getByRole("alertdialog").waitFor();
      await page.keyboard.press("Escape");
      await page.getByRole("alertdialog").waitFor({ state: "hidden" });
      await checkDetails();
      if (guest) {
        // Mistakes show up at the field, before anything is sent.
        const email = form.locator("input[name=email]");
        await email.fill("jana@gmail");
        await review.click();
        await main.getByText(/name@example\.com/).waitFor();
        assert.equal(await email.getAttribute("aria-invalid"), "true");
        assert.ok(await email.evaluate((el) => el === document.activeElement));
        await email.fill("guest@example.invalid");
        await form.locator("input[name=phone]").fill("0900/123 456");
      }
      await review.click();
      await main
        .getByRole("heading", {
          name: guest ? "Check your order" : "Skontrolujte objednávku",
        })
        .waitFor();
      assert.equal(await page.evaluate(() => scrollY), 0);
      const place = main.getByRole("button", {
        name: guest
          ? "Order with obligation to pay"
          : "Objednať s povinnosťou platby",
      });
      await place.waitFor();
      if (guest) {
        await page.goBack();
        await review.waitFor();
        assert.equal(
          await form.locator("input[name=phone]").inputValue(),
          "0900/123 456",
        );
        await form.locator("input[name=phone]").fill("+421 900 000 000");
        await review.click();
        await place.waitFor();
      }
      // Nothing is sent until the customer agrees.
      const agree = main.getByRole("checkbox");
      assert.equal(await agree.isChecked(), false);
      await place.click();
      await main
        .getByText(guest ? /Please tick this box/ : /označte toto políčko/)
        .waitFor();
      assert.equal(
        await db.prepare('SELECT count(*) n FROM "order"').first("n"),
        0,
      );
      for (const path of guest
        ? ["/en/terms", "/en/privacy"]
        : ["/sk/obchodne-podmienky", "/sk/ochrana-osobnych-udajov"])
        assert.equal(
          await main
            .locator("label:has(input[name=terms])")
            .locator(`a[target=_blank][href="${path}"]`)
            .count(),
          1,
        );
      await agree.check();
      const edit = main.getByRole("button", {
        name: guest ? "Edit details" : "Upraviť údaje",
      });
      await edit.click();
      await checkDetails();
      await review.click();
      await place.waitFor();
      if (guest) {
        await db
          .prepare("UPDATE product SET pricing=?")
          .bind(JSON.stringify({ formula: "files.totalPieces * 3" }))
          .run();
        await place.click();
        await review.waitFor();
        await capture("changed");
        assert.equal(
          await db.prepare('SELECT count(*) n FROM "order"').first("n"),
          0,
        );
        assert.equal(
          await form.locator("select[name=point]").inputValue(),
          "Z001",
        );
        await review.click();
        await agree.check();
      }
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      );
      if (!guest) {
        for (const width of [320, 359, 360, 430, 500, 390]) {
          await page.setViewportSize({ width, height: 844 });
          assert.ok(
            await page.evaluate(
              () => document.documentElement.scrollWidth <= innerWidth + 1,
            ),
            "Slovak review at " + width,
          );
        }
      }
      await capture("review");
      const manifest = JSON.parse(
        readFileSync(".next/server/server-reference-manifest.json", "utf8"),
      );
      const actionId = (name) =>
        Object.entries(manifest.node).find(
          ([, v]) => v.exportedName === name,
        )[0];
      const submit = actionId("placeOrder");
      const lookup = actionId("recoverOrder");
      let attempts = 0,
        checks = 0;
      let lookupBody, reviewedOrder;
      await page.route("**/*", async (route) => {
        const request = route.request();
        const action = request.headers()["next-action"];
        if (action === submit) {
          attempts++;
          if (attempts === 1) reviewedOrder = request.postData();
          if (attempts === 2) {
            const response = await route.fetch();
            assert.equal(response.status(), 200);
          }
          return route.abort("connectionreset");
        }
        if (action === lookup) {
          checks++;
          lookupBody = request.postData();
          if (checks === 1) return route.abort("connectionreset");
        }
        return route.fallback();
      });
      await place.click();
      const status = main.getByRole("button", {
        name: guest ? "Check order status" : "Overiť stav objednávky",
      });
      await status.waitFor();
      assert.equal(await place.count(), 0);
      assert.equal(attempts, 1);
      const summaryHeading = main.getByRole("heading", {
        name: guest ? "Order summary" : "Prehľad objednávky",
      });
      const notice = main.getByRole("status").filter({
        hasText: guest ? /your order/i : /objednávku/i,
      });
      assert.equal(
        await notice.innerText(),
        guest
          ? "We’ll check if your order went through when you’re back online."
          : "Po obnovení spojenia automaticky overíme, či sme objednávku prijali.",
      );
      const indicator = notice.locator('[aria-hidden="true"]');
      const animation = () =>
        indicator.evaluate((el) => getComputedStyle(el).animationName);
      assert.equal(await animation(), "pulse");
      await viewport("offline", summaryHeading);
      await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "dark" });
      assert.equal(await animation(), "none");
      const previous = page.viewportSize();
      await page.setViewportSize({ width: 320, height: 900 });
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      await viewport("offline-dark", summaryHeading);
      await page.setViewportSize(previous);
      await page.emulateMedia({
        reducedMotion: "no-preference",
        colorScheme: "light",
      });
      if (guest) await status.click();
      else await page.evaluate(() => window.dispatchEvent(new Event("online")));
      await place.waitFor();
      assert.equal(
        await notice.innerText(),
        guest
          ? "We didn’t receive your order. You can safely place it again."
          : "Objednávku sme neprijali. Môžete ju bezpečne odoslať znova.",
      );
      assert.equal(await indicator.count(), 0);
      assert.equal(attempts, 1);
      assert.equal(checks, 2);
      assert.equal(
        await db.prepare('SELECT count(*) n FROM "order"').first("n"),
        0,
      );
      assert.equal(
        await db.prepare("SELECT count(*) n FROM outbox").first("n"),
        0,
      );
      assert.ok(await agree.isChecked());
      if (guest) {
        // Replay the reviewed request against two concurrent cart edits, including
        // a photo replacement at the same price and with the same saved timestamp.
        const { id, content } = await db
          .prepare(
            `SELECT id,content FROM "guest-cart" WHERE json_array_length(content,'$.items')>0`,
          )
          .first();
        const store = (value) =>
          db
            .prepare('UPDATE "guest-cart" SET content=? WHERE id=?')
            .bind(value, id)
            .run();
        for (const edit of ["copies", "photo"]) {
          const cart = JSON.parse(content);
          const file = cart.items[0].files.items[0];
          if (edit === "copies") file.pieces = (file.pieces ?? 1) + 1;
          else file.s3Key = file.s3Key.slice(0, -36) + crypto.randomUUID();
          await store(JSON.stringify(cart));
          const response = await page.request.post(path + "?bag=1", {
            headers: {
              "next-action": submit,
              "content-type": "text/plain;charset=UTF-8",
              accept: "text/x-component",
              origin,
            },
            data: reviewedOrder,
          });
          assert.equal(response.status(), 200);
          assert.match(await response.text(), /"error":"changed"/);
        }
        await store(content);
        assert.equal(
          await db.prepare('SELECT count(*) n FROM "order"').first("n"),
          0,
        );
      }
      await capture("retry");
      await viewport("unsent", summaryHeading);
      await place.click();
      await page.waitForURL(guest ? "**/en/receipt/*" : "**/sk/potvrdenie/*");
      assert.equal(attempts, 2);
      assert.equal(checks, 3);
      assert.match(lookupBody, /^\["[a-f0-9]{64}"\]$/);
      const accepted = await db.prepare('SELECT * FROM "order"').first();
      assert.ok(accepted);
      assert.equal(accepted.total, guest ? 2350 : 1870);
      assert.equal(accepted.paid, 0);
      const snapshot = JSON.parse(accepted.snapshot);
      assert.match(snapshot.terms.version, /^[a-f0-9]{64}$/);
      assert.ok(
        Math.abs(Date.now() - Date.parse(snapshot.terms.accepted)) < 60000,
      );
      assert.equal(snapshot.lines[0].quantity, 7);
      assert.equal(
        snapshot.checkout.payment,
        guest ? "transfer" : "collection",
      );
      assert.equal(snapshot.checkout.point, guest ? "Z001" : "");
      if (!guest) {
        assert.equal(snapshot.checkout.phone, "+421 900 000 123");
        assert.equal(snapshot.checkout.address.additional, "3A");
        assert.equal(
          await db
            .prepare("SELECT phone FROM user WHERE id='customer'")
            .first("phone"),
          "+421 900 000 000",
        );
      }
      const receipt =
        (guest ? "/en/receipt/" : "/sk/potvrdenie/") + accepted.id;
      await page.waitForURL(origin + receipt);
      await main.getByText(new RegExp(accepted.reference)).first().waitFor();
      await page.reload();
      const supportPhone = guest ? "+421 917 689 801" : "0917 689 801";
      const call = 'a[href="tel:+421917689801"]';
      const write =
        'a[href="mailto:info@pixea.sk?subject=Pixea%20' +
        accepted.reference +
        '"]';
      assert.equal(await main.locator(call).innerText(), supportPhone);
      assert.equal(await main.locator(write).count(), 1);
      await capture("receipt");
      if (guest) {
        const pixels = await main.getByAltText("PAY by square").screenshot();
        const { data, info } = await sharp(pixels)
          .ensureAlpha()
          .raw()
          .toBuffer({ resolveWithObject: true });
        const qr = jsQR(new Uint8ClampedArray(data), info.width, info.height);
        assert.ok(qr, "The displayed payment code must scan");
        const [instruction] = decode(qr.data).payments;
        assert.equal(instruction.amount, accepted.total / 100);
        assert.equal(instruction.currencyCode, "EUR");
        assert.equal(instruction.variableSymbol, accepted.reference);
        assert.equal(instruction.bankAccounts[0].iban, snapshot.bank.iban);
        assert.equal(instruction.beneficiary.name, snapshot.bank.name);
        await page
          .context()
          .grantPermissions(["clipboard-read", "clipboard-write"], { origin });
        for (const [label, expected] of [
          ["Amount", (accepted.total / 100).toFixed(2)],
          ["Beneficiary", snapshot.bank.name],
          ["IBAN", snapshot.bank.iban],
          ["Variable symbol", accepted.reference],
        ]) {
          await main.getByRole("button", { name: "Copy " + label }).click();
          await page.getByText("Copied", { exact: true }).first().waitFor();
          await eventually(
            async () =>
              (await page.evaluate(() => navigator.clipboard.readText())) ===
              expected,
          );
        }
      }
      assert.equal(
        await main.locator("img[alt='PAY by square']").count(),
        guest ? 1 : 0,
      );
      assert.equal(
        await db.prepare('SELECT count(*) n FROM "order"').first("n"),
        1,
      );
      assert.equal(
        await db.prepare("SELECT count(*) n FROM outbox").first("n"),
        2,
      );
      const other = await client();
      await other.goto(receipt);
      const denied = await other.request.post(path + "?bag=1", {
        headers: {
          "next-action": lookup,
          "content-type": "text/plain;charset=UTF-8",
          accept: "text/x-component",
          origin,
        },
        data: lookupBody,
      });
      assert.equal(denied.status(), 200);
      const body = await denied.text();
      assert.ok(!body.includes(accepted.id));
      assert.match(body, /"error":"(changed|retry)"/);
      assert.ok(
        !(await other.locator("main").innerText()).includes(accepted.reference),
      );
      await eventually(() => mail.length === 1);
      assert.match(mail[0].text, new RegExp(accepted.reference));
      assert.ok(!JSON.stringify(mail[0]).includes("staff@"));
      const [, , terms, guarantee] = mail[0].attachments;
      assert.deepEqual(
        Buffer.from(guarantee.content, "base64"),
        readFileSync(`public/legal/guarantee-${guest ? "en" : "sk"}.pdf`),
      );
      assert.equal(
        terms.filename,
        guest ? "terms.txt" : "obchodne-podmienky.txt",
      );
      assert.match(
        Buffer.from(terms.content, "base64").toString(),
        /D\.MEDIA, s\.r\.o\.[^]*108\/2024/,
      );
      assert.match(mail[0].text, /10 × 15 cm · 7/);
      const viaMail = await client();
      const link = new URL(
        mail[0].text.match(/https:\/\/shop.example.invalid\/[^\s]+/)[0],
      );
      const expires = await db
        .prepare("SELECT expires FROM verificationToken WHERE identifier=?")
        .bind(accepted.email)
        .first("expires");
      assert.ok(Math.abs(expires - Date.now() - 24 * 3600000) < 60000);
      const letter = await viaMail.context().newPage();
      await letter.setContent(mail[0].html);
      assert.equal(await letter.locator(call).innerText(), supportPhone);
      assert.equal(await letter.locator(write).count(), 1);
      assert.ok(mail[0].text.includes(supportPhone));
      assert.equal(
        await letter.locator("a[href^='https:']").getAttribute("href"),
        link.href,
      );
      onlyLogo(mail[0]);
      assert.ok(
        await letter.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      if (process.env.CHECKOUT_SHOTS)
        await letter.screenshot({
          path: process.env.CHECKOUT_SHOTS + "/" + locale + "-order-email.png",
        });
      await letter.close();
      for (let visit = 0; visit < 2; visit++) {
        await viaMail.goto(link.pathname + link.search + link.hash);
        await viaMail.waitForURL(origin + receipt);
        await viaMail
          .locator("main")
          .getByText(new RegExp(accepted.reference))
          .first()
          .waitFor();
      }
      if (process.env.CHECKOUT_SHOTS)
        await viaMail.screenshot({
          path: process.env.CHECKOUT_SHOTS + "/" + locale + "-reopened.png",
          animations: "disabled",
        });
      await viaMail.goto("/" + locale + "/auth?tab=orders");
      const purchase = viaMail.locator('main a[href*="' + accepted.id + '"]');
      await purchase.waitFor();
      const summary = (await purchase.innerText()).replace(/\s+/g, " ");
      assert.ok(
        summary.includes(
          guest ? "7 prints · 10 × 15 cm" : "7 fotiek · 10 × 15 cm",
        ),
      );
      assert.ok(summary.includes("#" + accepted.reference));
      if (process.env.CHECKOUT_SHOTS)
        await viaMail.screenshot({
          path: process.env.CHECKOUT_SHOTS + "/" + locale + "-history.jpg",
          quality: 88,
          animations: "disabled",
          fullPage: true,
        });
      await purchase.click();
      await viaMail.waitForURL(origin + receipt);
      reject = false;
      const staff = await client("admin");
      await staff.goto("/en/orders/" + accepted.id);
      const second = await staff.context().newPage();
      await second.goto("/en/orders/" + accepted.id);
      await Promise.all(
        [staff, second].map((tab) =>
          tab.getByRole("button", { name: "Retry delivery" }).click(),
        ),
      );
      await eventually(
        async () =>
          (await db
            .prepare("SELECT count(*) n FROM outbox WHERE sent IS NOT NULL")
            .first("n")) === 2,
      );
      await eventually(() => mail.length === 2);
      assert.ok(JSON.stringify(mail[1].to).includes("staff@"));
      assert.equal(mail[1].attachments.length, 2);
      const archive = "/api/staff/orders/" + accepted.id + "?archive=1";
      assert.equal((await viaMail.request.get(archive)).status(), 404);
      const job = await staff.request.get(archive);
      assert.equal(job.status(), 200);
      const entries = unzipSync(await job.body());
      const files = snapshot.lines[0].item.files.items;
      assert.deepEqual(
        files.map((file) => file.pieces),
        [4, 3],
      );
      const printManifest = new TextDecoder().decode(entries["Pixea.txt"]);
      assert.ok(printManifest.startsWith("Pixea #" + accepted.reference));
      assert.equal(Object.keys(entries).length, 3);
      for (const [i, source] of [
        "public/family.jpg",
        "public/products/custom.jpg",
      ].entries()) {
        const name = `1/${i + 1}-${files[i].pieces}x-${files[i].name}`;
        assert.ok(printManifest.split("\n").includes(name));
        assert.deepEqual(Buffer.from(entries[name]), readFileSync(source));
      }
      if (guest) {
        const secondReceipt = await page.context().newPage();
        await secondReceipt.setViewportSize({ width: 390, height: 844 });
        await secondReceipt.goto(origin + receipt);
        assert.ok(
          await secondReceipt.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        );
        if (process.env.CHECKOUT_SHOTS)
          await secondReceipt.screenshot({
            path: process.env.CHECKOUT_SHOTS + "/transfer-mobile.png",
            fullPage: true,
          });
        await secondReceipt.emulateMedia({ colorScheme: "dark" });
        await secondReceipt.locator("html.dark").waitFor();
        if (process.env.CHECKOUT_SHOTS)
          await secondReceipt.screenshot({
            path: process.env.CHECKOUT_SHOTS + "/transfer-mobile-dark.png",
            fullPage: true,
          });
        await secondReceipt.emulateMedia({ colorScheme: "light" });
        await secondReceipt.locator("html.light").waitFor();
        await secondReceipt.evaluate(() => {
          Object.defineProperty(navigator, "clipboard", { value: undefined });
        });
        await secondReceipt.getByRole("button", { name: "Copy IBAN" }).click();
        await secondReceipt
          .getByText("Copy the selected value manually.", { exact: true })
          .waitFor();
        assert.equal(
          await secondReceipt.evaluate(() => getSelection().toString()),
          snapshot.bank.iban,
        );
        await secondReceipt
          .getByRole("button", { name: "Check payment" })
          .click();
        await secondReceipt.getByText(/don’t send another/).waitFor();
        await secondReceipt.context().setOffline(true);
        await staff
          .locator("summary")
          .filter({ hasText: "Record payment" })
          .click();
        await staff
          .getByRole("button", { name: /Confirm bank receipt/ })
          .click();
        await eventually(
          async () =>
            (await db.prepare('SELECT paid FROM "order"').first("paid")) === 1,
        );
        await secondReceipt.context().setOffline(false);
        for (const tab of [secondReceipt, page]) {
          await tab
            .getByText(/Payment received/)
            .first()
            .waitFor({ timeout: 26000 });
          assert.equal(
            await tab.getByRole("button", { name: "Copy IBAN" }).count(),
            0,
          );
          assert.equal(
            await tab.locator('img[alt="PAY by square"]').count(),
            0,
          );
          assert.equal(
            await tab.getByRole("button", { name: "Check payment" }).count(),
            0,
          );
        }
        await capture("paid");
        if (process.env.CHECKOUT_SHOTS)
          await secondReceipt.screenshot({
            path: process.env.CHECKOUT_SHOTS + "/paid-mobile.jpg",
            quality: 88,
            fullPage: true,
          });
      } else {
        assert.equal(
          await main
            .getByRole("button", { name: "Skontrolovať platbu" })
            .count(),
          0,
        );
      }
      await staff.reload();
      await staff
        .locator("#conversation textarea[name=message]")
        .fill("Please confirm the finish.");
      await staff.getByRole("button", { name: "Send message" }).click();
      await eventually(() => mail.length === 3);
      assert.match(mail[2].text, /Please confirm the finish/);
      assert.equal(
        await db.prepare('SELECT status FROM "order"').first("status"),
        "new",
      );
      await staff.reload();
      await staff
        .locator("#status")
        .getByRole("button", { name: "Delivered" })
        .click();
      await staff.locator("textarea[name=note]").fill("Thank you.");
      await staff.getByRole("button", { name: "Change status" }).click();
      await staff.getByRole("button", { name: "Send now" }).click();
      await eventually(() => mail.length === 4);
      assert.match(mail[3].text, /Thank you\./);
      assert.equal(
        mail.filter((m) => /Leave feedback|Ohodnotiť objednávku/.test(m.text))
          .length,
        1,
      );
      await viaMail.reload();
      await viaMail.locator("textarea[name=response]").fill("Good print");
      await viaMail
        .getByRole("button", {
          name: guest ? "Share feedback" : "Odoslať hodnotenie",
        })
        .click();
      await eventually(
        async () =>
          (await db.prepare("SELECT count(*) n FROM feedback").first("n")) ===
          1,
      );
      assert.equal(mail.length, 4);
      const day = 86400000;
      const deadline = await db
        .prepare('SELECT photoExpires FROM "order"')
        .first("photoExpires");
      assert.ok(Math.abs(deadline - Date.now() - 60 * day) < 60000);
      const original = snapshot.lines[0].item.files.items[0];
      assert.ok(original.metadata.checksum);
      const url = "/api/staff/orders/" + accepted.id + "?line=0&photo=0";
      const photos = await mf.getR2Bucket("PHOTOS");
      const env = { DB: db, PHOTOS: photos };
      await staff.reload();
      await staff.getByRole("button", { name: "Keep the photos" }).click();
      await staff
        .getByRole("button", { name: "Turn on automatic deletion" })
        .waitFor();
      await db
        .prepare('UPDATE "order" SET photoExpires=?')
        .bind(Date.now() - day)
        .run();
      assert.equal((await staff.request.get(url)).status(), 200);
      assert.equal((await sweep(env, Date.now() + 8 * day, true)).removed, 0);
      await staff
        .getByRole("button", { name: "Turn on automatic deletion" })
        .click();
      await staff.getByText(/no longer available/).waitFor();
      assert.equal((await staff.request.get(url)).status(), 404);
      assert.ok(await photos.head("original/" + original.s3Key));
      if (!guest) {
        assert.equal((await sweep(env, Date.now() + 8 * day, true)).removed, 0);
        assert.ok(await photos.head("original/" + original.s3Key));
        await staff
          .locator("summary")
          .filter({ hasText: "Record payment" })
          .click();
        await staff
          .getByRole("button", { name: /Confirm carrier collection/ })
          .click();
        await staff.getByText(/Payment received/).waitFor();
      }
      assert.deepEqual(
        await db
          .prepare(
            'SELECT paid, settledCents, settledBy, status FROM "order" WHERE id=?',
          )
          .bind(accepted.id)
          .first(),
        {
          paid: 1,
          settledCents: accepted.total,
          settledBy: "admin",
          status: "delivered",
        },
      );
      const result = await sweep(env, Date.now() + 8 * day, true);
      assert.equal(result.removed, 4);
      assert.equal(await photos.head("original/" + original.s3Key), null);
      assert.equal(await photos.head("thumbnail/" + original.s3Key), null);
      assert.equal(
        await db.prepare('SELECT snapshot FROM "order"').first("snapshot"),
        accepted.snapshot,
      );
      await viaMail.reload();
      await viaMail
        .getByRole("heading", {
          name: guest
            ? "These photos are no longer available"
            : "Fotky už nie sú dostupné",
        })
        .waitFor();
      if (process.env.PIXEA_SHOTS)
        await viaMail.screenshot({
          path: `${process.env.PIXEA_SHOTS}/expired-${guest ? "en" : "sk"}.png`,
          fullPage: true,
        });
      await viaMail
        .getByRole("button", {
          name: guest
            ? "Reorder with new photos"
            : "Objednať s novými fotografiami",
        })
        .click();
      await viaMail.waitForURL(
        origin + (guest ? "/en/order" : "/sk/objednavka"),
      );
      assert.equal(
        await viaMail
          .getByText(
            /Email me about unfinished orders|Stop bag reminders|Vypnúť pripomienky|Pripomenúť rozpracovanú/,
          )
          .count(),
        0,
      );
      if (guest)
        assert.equal(
          await db
            .prepare(
              "SELECT reminderLocale FROM user WHERE email='guest@example.invalid'",
            )
            .first("reminderLocale"),
          // New accounts get reminders. Opened from an email there is no
          // language cookie, so they fall back to Slovak.
          "sk",
        );
      assert.equal(mail.length, 4);
    },
  );
}

test("the live shop hides unapproved terms and takes no orders without them", async (t) => {
  const { origin, close } = await startShop({ checkout: true, drafts: false });
  t.after(close);
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(20000);
  for (const path of ["/en/terms", "/en/privacy", "/sk/obchodne-podmienky"]) {
    await page.goto(origin + path);
    await page.locator("main h1").waitFor();
    assert.ok(!(await page.locator("main").innerText()).includes("36487708"));
  }
  await page.goto(origin + "/en/order");
  const main = page.locator("main");
  await main
    .locator('input[type="file"]')
    .first()
    .setInputFiles({
      name: "photo.jpg",
      mimeType: "image/jpeg",
      buffer: readFileSync("public/family.jpg"),
    });
  await leaveFiles(page);
  await main.getByRole("button", { name: "Continue", disabled: false }).click();
  await main.getByRole("link", { name: "Edit item" }).waitFor();
  assert.equal(await main.locator("input[name=email]").count(), 0);
  assert.equal(await main.getByRole("checkbox").count(), 0);
});

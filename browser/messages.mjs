import { assignRole } from "./role-fixture.mjs";
import { onlyLogo, words } from "../tests/letter.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { randomBytes } from "node:crypto";
import { Webhook } from "standardwebhooks";
import { startShop } from "./local.mjs";

const day = 86_400_000;

async function seed(db, locale) {
  const id = crypto.randomUUID();
  const email = "buyer@example.invalid";
  const reference = "2601001234";
  const account = locale === "sk";
  const snapshot = {
    locale,
    lines: [
      {
        name: { en: "Photo prints", sk: "Fotografie" },
        quantity: 6,
        perPhoto: true,
        cents: 1200,
        options: { en: [], sk: [] },
        item: {
          id: "prints",
          productId: "sample",
          size: { dimensions: [100, 150] },
          configuration: [],
          files: {
            pieces: 1,
            items: [
              {
                id: "one",
                name: "private-family.jpg",
                s3Key: "private-key",
                pieces: 6,
                size: 100,
              },
            ],
          },
        },
      },
    ],
    checkout: {
      email,
      phone: "+421 900 000 000",
      payment: account ? "collection" : "transfer",
      delivery: "courier",
    },
    destination: "Testovacia 1, 811 01 Bratislava",
    deliveryFee: 350,
    paymentFee: account ? 120 : 0,
    total: account ? 1670 : 1550,
  };
  if (account)
    await db
      .prepare(
        "INSERT INTO user(id,email,emailVerified,reminderLocale) VALUES('buyer',?,1,'sk')",
      )
      .bind(email)
      .run();
  await db
    .prepare(
      `INSERT INTO "order"(id,reference,email,total,snapshot,userId)
    VALUES(?,?,?,?,?,?)`,
    )
    .bind(
      id,
      reference,
      email,
      snapshot.total,
      JSON.stringify(snapshot),
      account ? "buyer" : null,
    )
    .run();
  const question = account
    ? "Prajete si na všetkých fotografiách matný papier?"
    : "Would you like matte paper for all six prints?";
  for (const staff of [0, 1]) {
    await db
      .prepare(
        "INSERT INTO outbox(id,orderId,staff,status,revision) VALUES(?,?,?,'new',0)",
      )
      .bind(crypto.randomUUID(), id, staff)
      .run();
  }
  return { id, email, reference, question };
}

async function shot(element, name) {
  if (process.env.MESSAGE_SHOTS)
    await element.screenshot({
      path: process.env.MESSAGE_SHOTS + "/" + name + ".png",
      animations: "disabled",
    });
}

for (const locale of ["en", "sk"]) {
  const sk = locale === "sk";
  test(
    locale +
      " order mail in sequence, verified provider decision and private feedback",
    async (t) => {
      let fail = true;
      const incoming = new Map();
      const secret = "whsec_" + randomBytes(32).toString("base64");
      const completion = (msg) =>
        fail && /delivered|doručená/.test(msg.subject);
      const { db, origin, mail, close } = await startShop({
        checkout: true,
        resendSecret: sk && secret,
        inbound: sk && { route: true, get: (id) => incoming.get(id) },
        loseMailResponse: (msg) => !sk && completion(msg),
        rejectMail: (msg) => sk && completion(msg),
      });
      t.after(close);
      const { id, email, reference, question } = await seed(db, locale);
      const browser = await chromium.launch({
        executablePath: process.env.CHROMIUM_PATH,
      });
      t.after(() => browser.close());
      async function client() {
        const context = await browser.newContext({
          baseURL: origin,
          viewport: { width: sk ? 390 : 980, height: 850 },
        });
        context.setDefaultTimeout(30000);
        await context.route("**/*", (route) =>
          new URL(route.request().url()).origin === origin
            ? route.continue()
            : route.abort(),
        );
        return context;
      }
      const admin = await client();
      const buyer = await client();
      const token = crypto.randomUUID();
      await db
        .prepare(
          "INSERT INTO user(id,email,emailVerified) VALUES('admin','admin@example.invalid',1)",
        )
        .run();
      await assignRole(db, "admin", "admin");
      await db
        .prepare(
          "INSERT INTO session(sessionToken,userId,expires) VALUES(?,'admin',?)",
        )
        .bind(token, Date.now() + 300000)
        .run();
      await admin.addCookies([
        { name: "authjs.session-token", value: token, url: origin },
      ]);
      const staff = await admin.newPage();
      const url = (sk ? "/sk/objednavky/" : "/en/orders/") + id;
      assert.equal(
        (await buyer.request.get(url, { maxRedirects: 0 })).status(),
        307,
      );
      await staff.goto(url);
      const panel = staff.locator("#messages");
      const retry = panel.getByRole("button", {
        name: sk ? "Skúsiť znova" : "Retry delivery",
      });
      await retry.click();
      await panel.waitFor({ state: "detached" });
      assert.equal(mail.length, 2);

      async function submit(page, button) {
        const saved = page.waitForResponse(
          (r) =>
            r.request().method() === "POST" &&
            new URL(r.url()).pathname === url,
        );
        await button.click();
        assert.equal((await saved).status(), 200);
      }
      async function update(page, status, note = "") {
        const labels = {
          processed: sk ? "Vo výrobe" : "In production",
          delivery: sk ? "Na ceste" : "On the way",
          delivered: sk ? "Doručená" : "Delivered",
        };
        if (status === "new") {
          await page.locator("#conversation textarea[name=message]").fill(note);
          await submit(
            page,
            page.getByRole("button", {
              name: sk ? "Odoslať správu" : "Send message",
            }),
          );
          return;
        }
        await page
          .locator("#status")
          .getByRole("button", { name: labels[status] })
          .click();
        const dialog = page.getByRole("alertdialog");
        await dialog.locator("textarea").fill(note);
        await submit(
          page,
          dialog.getByRole("button", {
            name: sk ? "Zmeniť stav" : "Change status",
          }),
        );
      }
      // A status email waits a few minutes, so that a mistake can be undone.
      const held = staff.locator("#status [role=status]");
      const release = async () => {
        await submit(
          staff,
          held.getByRole("button", { name: sk ? "Odoslať hneď" : "Send now" }),
        );
        await held.waitFor({ state: "detached" });
      };
      const state = () =>
        db
          .prepare('SELECT revision,status FROM "order" WHERE id=?')
          .bind(id)
          .first();
      await staff.locator("#conversation textarea[name=message]").fill("   ");
      assert.ok(
        await staff
          .getByRole("button", {
            name: sk ? "Odoslať správu" : "Send message",
          })
          .isDisabled(),
      );
      assert.deepEqual(await state(), { revision: 0, status: "new" });
      const stale = await admin.newPage();
      await stale.goto(url);
      await Promise.all([
        update(staff, "new", question),
        update(stale, "new", question),
      ]);
      assert.deepEqual(await state(), { revision: 1, status: "new" });
      assert.equal(mail.length, 3);
      await staff.reload();
      await stale.reload();
      await update(staff, "processed", "Clicked by mistake");
      await held.waitFor();
      assert.equal(mail.length, 3);
      await submit(
        staff,
        held.getByRole("button", { name: sk ? "Vrátiť späť" : "Undo" }),
      );
      await held.waitFor({ state: "detached" });
      assert.equal((await state()).status, "new");
      assert.equal(mail.length, 3);
      await stale.reload();
      await update(staff, "delivery");
      await release();
      await update(stale, "processed", "Outdated note");
      assert.deepEqual(await state(), { revision: 4, status: "delivery" });
      assert.equal(mail.length, 4);
      await staff.reload();
      await stale.reload();
      await update(
        staff,
        "delivered",
        sk ? "Ďakujeme za dôveru." : "Thank you for printing with us.",
      );
      await release();
      await update(stale, "delivered", "Duplicate invitation");
      assert.deepEqual(await state(), { revision: 5, status: "delivered" });
      await panel.getByRole("status").filter({ hasText: /· 1$/ }).waitFor();
      assert.equal(mail.length, sk ? 4 : 5);
      const alert = mail.find((m) => m.to === "staff@example.invalid");
      assert.ok(alert.text.includes("/sk/objednavky/" + id));
      assert.ok(alert.subject.includes(reference));
      assert.doesNotMatch(alert.text, /auth\?|private-|buyer@/);

      fail = false;
      const ago = Date.now() - day - 60000;
      await db
        .prepare(
          "UPDATE outbox SET tried=?,payload=json_set(payload,'$.firstAttemptAt',?) WHERE sent IS NULL",
        )
        .bind(new Date(ago).toISOString(), ago)
        .run();
      await staff.reload();
      await panel.locator("select").waitFor();
      assert.equal(await retry.count(), 0);
      assert.ok(
        await staff.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      if (!sk) await staff.setViewportSize({ width: 584, height: 850 });
      await shot(panel, locale + "-paused");

      const revoked = await client();
      await revoked.addCookies(await admin.cookies());
      const signedOut = await revoked.newPage();
      await signedOut.goto(url);
      await signedOut.locator("#messages select").selectOption("rejected");
      await revoked.clearCookies();
      await submit(signedOut, signedOut.locator("#messages button"));
      assert.equal(
        await db
          .prepare(
            "SELECT count(*) n FROM outbox WHERE sent IS NULL AND payload IS NOT NULL",
          )
          .first("n"),
        1,
      );
      await revoked.close();

      await stale.reload();
      for (const page of [staff, stale]) {
        const group = page.locator("#messages");
        await group
          .locator("select")
          .selectOption((page === staff) !== sk ? "accepted" : "rejected");
        await group.getByRole("button").click();
        await group.waitFor({ state: "detached" });
      }
      assert.equal(mail.length, 5);
      assert.equal(
        await db
          .prepare(
            "SELECT count(*) n FROM outbox WHERE sent IS NULL OR payload IS NOT NULL",
          )
          .first("n"),
        0,
      );
      const letters = mail.filter((m) => m.to === email);
      assert.equal(letters.length, 4);
      assert.match(
        letters[0].text,
        sk
          ? /Pri prevzatí zaplatíte.*16,70/
          : /QR code and bank details.*don’t pay again/,
      );
      for (const body of [letters[1].text, letters[1].html]) {
        assert.ok(body.includes(question));
        assert.doesNotMatch(body, /10 × 15 cm/);
        assert.match(
          body,
          sk
            ? /Čaká na kontrolu.*[^]*Odpovedať/
            : /Awaiting review[^]*reply to this email/,
        );
      }
      assert.match(letters[2].subject, sk ? /sú na ceste!/ : /on their way!/);
      for (const body of [letters[2].text, words(letters[2].html)]) {
        assert.doesNotMatch(
          body,
          /Aktuálny stav nájdete|check the latest update|Testovacia|12[.,]00/,
        );
        assert.match(
          body,
          sk
            ? /Fotografie · 10 × 15 cm · 6 ks/
            : /Photo prints · 10 × 15 cm · 6 prints/,
        );
        assert.match(body, sk ? /Zobraziť objednávku/ : /View my order/);
        if (sk) assert.match(body, /Pri prevzatí zaplatíte.*16,70/);
      }
      assert.match(
        letters[3].text,
        sk ? /Ďakujeme za dôveru\./ : /Thank you for printing/,
      );
      for (const body of [letters[3].text, letters[3].html])
        assert.match(
          body,
          sk
            ? /Vaše hodnotenie je súkromné a pomáha nám zlepšiť naše služby\.[^]*anonymne[^]*5 %[^]*obchodní sdělení[^]*Vypnúť ponuky/
            : /Your feedback is private and helps us improve our service\./,
        );
      // Guests have no account the discount could go to.
      if (!sk)
        assert.doesNotMatch(
          letters[3].text + letters[3].html,
          /5% off|Commercial message|unsubscribe/,
        );
      assert.equal(
        letters.filter((m) =>
          /Leave feedback|Ohodnotiť objednávku/.test(m.text),
        ).length,
        1,
      );
      const letter = await buyer.newPage();
      for (const [i, msg] of letters.entries()) {
        if (sk) {
          assert.match(msg.reply_to, /^[0-9a-f]{48}@pixea\.sk$/);
          assert.equal(msg.reply_to, letters[0].reply_to);
        } else assert.equal(msg.reply_to, "info@pixea.sk");
        assert.ok(msg.subject.includes(reference));
        assert.doesNotMatch(
          msg.html + msg.text,
          /Photos available until|Photos are kept|Fotografie dostupné do|Fotografie uchovávame/,
        );
        assert.doesNotMatch(
          JSON.stringify(msg),
          /staff@|private-|firstAttemptAt|\/objednavky\//,
        );
        if (i !== 3)
          assert.doesNotMatch(msg.html + msg.text, /discount|zľav|5% off/);
        const dark = i % 2 === (sk ? 1 : 0);
        await letter.emulateMedia({ colorScheme: dark ? "dark" : "light" });
        await letter.setContent(msg.html);
        assert.equal(await letter.locator("a[href^='mailto:']").count(), 1);
        assert.equal(await letter.locator("a[href^='tel:']").count(), 1);
        onlyLogo(msg);
        const orderLink = letter.locator(
          "a[href^='https:']:not([href*='unsubscribe'])",
        );
        const href = await orderLink.getAttribute("href");
        assert.equal(
          await orderLink.evaluate((a) =>
            getComputedStyle(a).textDecorationLine.includes("underline"),
          ),
          i === 1,
        );
        assert.ok(msg.text.includes(href));
        assert.equal(new URL(href).searchParams.get("order"), id);
        for (const width of [320, sk ? 390 : 760]) {
          await letter.setViewportSize({ width, height: 820 });
          assert.ok(
            await letter.evaluate(
              () => document.documentElement.scrollWidth <= innerWidth,
            ),
          );
        }
        await shot(
          letter.locator("body"),
          locale +
            "-" +
            ["confirmation", "question", "dispatch", "feedback"][i],
        );
      }

      const link = new URL(
        await letter.locator("a.primary").getAttribute("href"),
      );
      const receipt = origin + (sk ? "/sk/potvrdenie/" : "/en/receipt/") + id;
      if (sk)
        await db
          .prepare("UPDATE verificationToken SET expires=0 WHERE identifier=?")
          .bind(email)
          .run();
      const customer = await buyer.newPage();
      await customer.goto(link.pathname + link.search + link.hash);
      if (sk) {
        const submit = customer.locator(
          "main form:has(input:not([type=hidden])) button[type=submit]",
        );
        await customer.locator("main input[type=email]").fill(email);
        await submit.click();
        const code = customer.locator("input[name=token]");
        await code.waitFor();
        await code.fill(
          mail
            .at(-1)
            .text.match(/\b[A-Z0-9]{4}-[A-Z0-9]{4}\b/)[0]
            .replace("-", ""),
        );
        await submit.click();
      }
      await customer.waitForURL(receipt);
      await customer.locator("textarea[name=response]").waitFor();
      assert.doesNotMatch(
        await customer.locator("main").innerText(),
        /We keep your photos|Vaše fotky uchovávame/,
      );
      if (sk) {
        const payment = customer.locator("h2[role=status]");
        assert.match(await payment.innerText(), /^Dobierka\s*16,70/);
        await customer.getByText("Poplatok za dobierku").waitFor();
        await customer.goto("/en/receipt/" + id);
        assert.match(await payment.innerText(), /^Cash on delivery\s*€16.70/);
        await customer.getByText("Cash on delivery fee").waitFor();
        await customer.goto(receipt);
      }
      await shot(customer.locator("body"), locale + "-receipt");
      const second = await buyer.newPage();
      await second.goto(receipt);
      await Promise.all(
        [customer, second].map(async (page, i) => {
          await page
            .locator("textarea[name=response]")
            .fill("Private answer " + i);
          await page
            .getByRole("button", {
              name: sk ? "Odoslať hodnotenie" : "Share feedback",
            })
            .click();
          await page
            .getByText(
              sk ? "Ďakujeme za hodnotenie." : "Thank you for your feedback.",
            )
            .waitFor();
        }),
      );
      assert.equal(
        await db
          .prepare(
            "SELECT count(*) n FROM feedback WHERE orderId=? AND percent IS NULL",
          )
          .bind(id)
          .first("n"),
        1,
      );
      assert.equal(mail.length, sk ? 6 : 5);
      const before = await db
        .prepare('SELECT photoExpires, status, paid FROM "order" WHERE id=?')
        .bind(id)
        .first();
      const thread = customer.locator("#conversation");
      const box = thread.locator("textarea");
      assert.equal(await thread.getByText(question).count(), 1);
      assert.doesNotMatch(
        await thread.innerText(),
        /Private answer|Outdated note/,
      );
      const ask = sk
        ? "Dá sa objednať ešte jedna sada?"
        : "Could I order another set?";
      const answer = sk
        ? "Áno, napíšte nám počet kópií."
        : "Yes, just tell us how many copies you need.";
      await box.fill(ask);
      await thread.getByRole("button").click();
      await thread.getByText(ask, { exact: true }).waitFor();
      const toast = (text) =>
        thread.page().locator(".toast-viewport li").filter({ hasText: text });
      await toast(sk ? "Správa odoslaná." : "Message sent.").waitFor();
      assert.equal(await box.inputValue(), "");
      const notification = mail.at(-1);
      assert.equal(notification.to, "staff@example.invalid");
      assert.ok(
        notification.text.includes("/sk/objednavky/" + id + "#conversation"),
      );
      assert.ok(!notification.text.includes(ask));
      const unverified = await client();
      const other = await unverified.newPage();
      await other.goto(receipt);
      assert.equal(await other.locator("#conversation").count(), 0);
      assert.ok(!(await other.locator("main").innerText()).includes(ask));
      await unverified.close();
      await staff.reload();
      const staffThread = staff.locator("#conversation");
      await staffThread.getByText(ask).waitFor();
      await shot(staffThread, locale + "-staff-thread");
      if (sk) {
        const key = crypto.randomUUID();
        const data = {
          email_id: key,
          from: email,
          to: [letters[0].reply_to],
          message_id: "<" + key + "@example.invalid>",
        };
        incoming.set(key, {
          ...data,
          id: key,
          headers: { "Authentication-Results": "mx.example; dmarc=pass" },
          subject: "Otázka",
          text: "Stačia mi dve kópie.\n\n> https://pixea.sk/sk/auth?order=private",
          attachments: [],
        });
        const payload = JSON.stringify({ type: "email.received", data });
        const now = new Date();
        const response = await fetch(origin + "/api/webhooks/resend", {
          method: "POST",
          body: payload,
          headers: {
            "svix-id": key,
            "svix-timestamp": String(Math.floor(now.getTime() / 1000)),
            "svix-signature": new Webhook(secret).sign(key, now, payload),
          },
        });
        assert.equal(response.status, 200);
      }
      await staffThread.locator("textarea[name=message]").fill(answer);
      const count = mail.length;
      await submit(
        staff,
        staffThread.getByRole("button", {
          name: sk ? "Odoslať správu" : "Send message",
        }),
      );
      assert.equal(mail.length, count + 1);
      const followUp = mail.at(-1);
      assert.equal(followUp.reply_to, letters[0].reply_to);
      assert.equal(followUp.to, email);
      assert.ok(followUp.text.includes(answer));
      assert.doesNotMatch(
        followUp.text,
        /Leave feedback|Ohodnotiť objednávku|Your feedback is private|Vaše hodnotenie/,
      );
      assert.deepEqual(
        await db
          .prepare('SELECT photoExpires,status,paid FROM "order" WHERE id=?')
          .bind(id)
          .first(),
        before,
      );
      await letter.setContent(followUp.html);
      const destination = new URL(
        await letter.locator("a[href^='https:']").getAttribute("href"),
      );
      assert.equal(destination.searchParams.get("conversation"), "1");
      await customer.goto(
        destination.pathname + destination.search + destination.hash,
      );
      await customer.waitForURL(receipt + "#conversation");
      await thread.getByText(answer).waitFor();
      assert.equal(await thread.getByText(ask).count(), 1);
      if (sk) {
        await thread
          .getByText("Stačia mi dve kópie.", { exact: true })
          .waitFor();
        await staff.reload();
        await staffThread.getByText(/^E-mail · /).waitFor();
        await shot(staffThread, locale + "-inbound");
        await staffThread
          .getByRole("button", { name: "Označiť ako vybavené" })
          .click();
        await staffThread
          .getByText("Označiť ako vybavené")
          .waitFor({ state: "detached" });
      }
      await shot(thread, locale + "-conversation");
      assert.equal(
        await db
          .prepare("SELECT count(*) n FROM orderReply WHERE reviewed IS NULL")
          .first("n"),
        0,
      );
      await buyer.clearCookies();
      await box.fill("Session expired");
      await thread.getByRole("button").click();
      await toast(
        sk ? "Správu sa nepodarilo odoslať." : "Couldn’t send your message.",
      ).waitFor();
      assert.equal(
        await db
          .prepare(
            "SELECT count(*) n FROM orderReply WHERE body='Session expired'",
          )
          .first("n"),
        0,
      );
    },
  );
}

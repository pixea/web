import { assignRole } from "./role-fixture.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { startShop } from "./local.mjs";

for (const locale of ["sk", "en"]) {
  const sk = locale === "sk";
  test(
    locale +
      " search active and past orders, send an order note or a direct email, reconcile an uncertain copy",
    async (t) => {
      const support = "info@pixea.sk";
      const staff = sk ? "/sk/objednavky" : "/en/orders";
      const route = staff + (sk ? "/spravy" : "/messages");
      const outbox = route + "?sent=1";
      const email = "ema@example.invalid";
      const others = "martin@example.invalid";
      const subject = sk ? "Výber papiera" : "Paper finish";
      const note = sk
        ? "Pripravíme vám dve vzorky. Vyhovuje vám štvrtok?"
        : "We can prepare two samples for you. Does Thursday work?";
      const sent = [];
      const retrieved = new Set();
      const provider = crypto.randomUUID();
      let lose = false;
      const { db, mail, origin, close } = await startShop({
        checkout: true,
        sent: {
          list: () =>
            sent.map(({ id, from, to, subject }) => ({
              id,
              from,
              to,
              subject,
            })),
          get: (id) => {
            retrieved.add(id);
            return sent.find((item) => item.id === id);
          },
        },
        loseMailResponse: () => lose,
      });
      t.after(close);
      const browser = await chromium.launch({
        executablePath: process.env.CHROMIUM_PATH,
      });
      t.after(() => browser.close());
      const context = await browser.newContext({
        baseURL: origin,
        viewport: { width: sk ? 390 : 1100, height: 900 },
      });
      await context.route("**/*", (route) =>
        new URL(route.request().url()).origin === origin
          ? route.continue()
          : route.abort(),
      );
      const page = await context.newPage();
      page.setDefaultTimeout(30000);
      if (!sk) await page.emulateMedia({ colorScheme: "dark" });
      const session = crypto.randomUUID();
      await db
        .prepare(
          "INSERT INTO user(id,email,emailVerified) VALUES('admin','staff@example.invalid',1)",
        )
        .run();
      await assignRole(db, "admin", "admin");
      await db
        .prepare(
          "INSERT INTO session(sessionToken,userId,expires) VALUES(?,'admin',?)",
        )
        .bind(session, Date.now() + 600000)
        .run();
      await db
        .prepare("INSERT INTO user(id,email,emailVerified) VALUES('buyer',?,1)")
        .bind(email)
        .run();
      await db
        .prepare(
          "INSERT INTO session(sessionToken,userId,expires) VALUES('customer','buyer',?)",
        )
        .bind(Date.now() + 600000)
        .run();
      const reference = "2601001234";
      for (const [id, number, status, recipient, phone] of [
        ["past", "2601001231", "delivered", email, "+421 900 000 000"],
        [
          "prints",
          "2601001232",
          "delivery",
          "zuzana@example.invalid",
          "+421 900 123 000",
        ],
        ["today", reference, "new", email, "0900/000 000"],
      ]) {
        const snapshot = {
          locale,
          lines: [],
          checkout: {
            delivery: "courier",
            payment: "transfer",
            email: recipient,
            phone,
          },
          deliveryFee: 300,
          paymentFee: 0,
          destination: "Bratislava",
          total: 1800,
        };
        await db
          .prepare(
            'INSERT INTO "order"(id,reference,email,status,phone,total,snapshot) VALUES(?,?,?,?,?,1800,?)',
          )
          .bind(id, number, recipient, status, phone, JSON.stringify(snapshot))
          .run();
      }
      await db
        .prepare(
          "INSERT INTO outbox(id,orderId,staff,status,revision,note,sent) VALUES('old','past',0,'processed',2,?,?)",
        )
        .bind(
          sk ? "Fotografie sú pripravené." : "Your photos are ready.",
          new Date().toISOString(),
        )
        .run();
      const signIn = async (value) =>
        context.addCookies([
          { name: "authjs.session-token", value, url: origin },
        ]);
      for (const token of ["", "customer"]) {
        if (token) await signIn(token);
        assert.equal(
          (await context.request.get(route, { maxRedirects: 0 })).status(),
          307,
        );
      }
      await signIn(session);
      const button = (name) => page.getByRole("button", { name, exact: true });
      const search = async (value) => {
        const input = page.getByRole("searchbox");
        await input.fill(value);
        await input.press("Enter");
      };
      const shot = async (name, element = page.locator("main")) => {
        await page.mouse.move(1, 1);
        await page.evaluate(() => document.fonts.ready);
        assert.ok(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        );
        if (process.env.MESSAGE_SHOTS)
          await element.screenshot({
            path:
              process.env.MESSAGE_SHOTS + "/" + locale + "-" + name + ".png",
            animations: "disabled",
          });
      };
      await page.goto(staff);
      await search("00421 900 000 000");
      await page.getByText("#2601001231", { exact: true }).waitFor();
      assert.equal(await page.locator("main ol a").count(), 2);
      assert.equal(page.url(), origin + staff);
      await shot("order-search");
      await search(" #" + reference + " ");
      await page
        .getByText("#2601001231", { exact: true })
        .waitFor({ state: "hidden" });
      assert.equal(await page.locator("main ol a").count(), 1);
      await page.locator("main ol a").click();
      await page.waitForURL(origin + staff + "/today");
      // The order page shows its own messages. The inbox has the same thread.
      await page
        .locator("main")
        .getByRole("heading", { name: sk ? "Správy" : "Messages" })
        .first()
        .waitFor();
      await page.goto(route + "?ticket=today");
      await page
        .getByRole("heading", { name: "#" + reference })
        .first()
        .waitFor();
      await shot("ticket");
      await page.goto(route + "?order=" + reference);
      const create = button(sk ? "Nová správa" : "New message");
      const next = button(sk ? "Skontrolovať" : "Review email");
      const deliver = button(sk ? "Odoslať e-mail" : "Send email");
      const compose = async () => {
        await page
          .getByLabel(sk ? "Predmet" : "Subject", { exact: true })
          .fill(subject);
        await page.locator("textarea").fill(note);
        await next.click();
      };
      await create.click();
      await compose();
      await shot("review");
      assert.equal(mail.length, 0);
      if (sk) {
        const retarget = (value) =>
          db
            .prepare(`UPDATE "order" SET email=? WHERE id='today'`)
            .bind(value)
            .run();
        await retarget(others);
        await deliver.click();
        await page.getByText("Skontrolujte príjemcu a správu.").waitFor();
        assert.equal(mail.length, 0);
        await retarget(email);
        await next.click();
      }
      await deliver.click();
      const accepted = page.getByText(sk ? "E-mail odoslaný." : "Email sent.", {
        exact: true,
      });
      await accepted.waitFor();
      assert.equal(mail.length, 1);
      assert.equal(mail[0].to, email);
      assert.equal(mail[0].subject, subject);
      assert.match(mail[0].text, /#/);
      assert.ok(mail[0].text.includes(note));
      assert.doesNotMatch(
        mail[0].text,
        /Thanks for your order|Ďakujeme za objednávku|PDF/,
      );
      assert.equal(
        (
          await db
            .prepare(
              "SELECT count(*) n FROM outbox WHERE orderId='today' AND staff=0 AND note=?",
            )
            .bind(note)
            .first()
        ).n,
        1,
      );
      assert.deepEqual(
        await db
          .prepare("SELECT paid,status,revision FROM 'order' WHERE id='today'")
          .first(),
        { paid: 0, status: "new", revision: 0 },
      );
      await page.goto(outbox);
      await create.click();
      await button(email).first().waitFor();
      await shot("picker");
      await search("two@example.invalid,other@example.invalid");
      await page.getByText(/jednu platnú|one valid/).waitFor();
      await button(sk ? "Zrušiť hľadanie" : "Clear search").click();
      await button(email).first().click();
      await button(sk ? "Zmeniť" : "Change").click();
      await search("  " + others.toUpperCase() + "  ");
      await page.getByRole("button", { name: /Napísať na|Write to/ }).click();
      await page
        .getByLabel(sk ? "Predmet" : "Subject", { exact: true })
        .fill(subject);
      await page.locator("textarea").fill(note);
      await shot("composer");
      await next.click();
      await deliver.click();
      await accepted.waitFor();
      assert.equal(mail.length, 2);
      assert.equal(mail[1].to, others);
      assert.equal(mail[1].reply_to, support);
      assert.doesNotMatch(mail[1].html, /\/auth\?|[?&]order=|receipt/);
      assert.ok(
        mail[1].text.includes(note) &&
          mail[1].html.includes(note) &&
          mail[1].text.includes(support),
      );
      const letter = await context.newPage();
      await letter.emulateMedia({ colorScheme: sk ? "light" : "dark" });
      await letter.setContent(mail[1].html);
      await shot("direct-email", letter.locator("body"));
      await page.goto(outbox);
      await shot("sent");
      if (sk) {
        await page.setViewportSize({ width: 320, height: 820 });
        await shot("compact");
        await page.setViewportSize({ width: 390, height: 900 });
      }
      await search("  " + email.toUpperCase() + " ");
      await page
        .getByText(others, { exact: true })
        .waitFor({ state: "hidden" });
      assert.equal(page.url(), origin + outbox);
      assert.equal(await page.locator("main ol li").count(), 2);
      await create.click();
      await button(email).first().click();
      await compose();
      lose = true;
      await deliver.click();
      await page
        .getByText(/čaká na odoslanie|saved and awaiting/)
        .first()
        .waitFor();
      assert.equal(mail.length, 3);
      await page.goto("about:blank");
      const envelope = {
        ...mail[2],
        id: provider,
        to: [email],
        last_event: "sent",
      };
      if (sk) sent.push(envelope, { ...envelope, id: crypto.randomUUID() });
      else
        sent.push({
          ...envelope,
          tags: [{ name: "pixea", value: crypto.randomUUID() }],
        });
      await db
        .prepare(
          `UPDATE directMail SET payload=json_set(payload,'$.firstAttemptAt',?) WHERE sent IS NULL`,
        )
        .bind(Date.now() - 86400000)
        .run();
      async function reviewPending() {
        retrieved.clear();
        const verified = page.waitForResponse(
          (r) => r.request().method() === "POST" && r.url() === origin + outbox,
        );
        await page.goto(outbox);
        const response = await verified;
        assert.equal(response.status(), 200);
        await t.waitFor(() => assert.equal(retrieved.size, sent.length), {
          timeout: 10000,
        });
      }
      await reviewPending();
      const paused = page.getByText(/Overte odoslanie|Check delivery/);
      await paused.waitFor();
      assert.equal(
        (
          await db
            .prepare("SELECT count(*) n FROM directMail WHERE sent IS NULL")
            .first()
        ).n,
        1,
      );
      await page.goto("about:blank");
      sent.splice(0, sent.length, envelope);
      await reviewPending();
      await paused.waitFor({
        state: "hidden",
      });
      assert.equal(
        (
          await db
            .prepare(
              "SELECT count(*) n FROM directMail WHERE providerId=? AND sent IS NOT NULL AND payload IS NULL",
            )
            .bind(provider)
            .first()
        ).n,
        1,
      );
      assert.equal(mail.length, 3);
    },
  );
}

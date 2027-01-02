import { assignRole } from "./role-fixture.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { Webhook } from "standardwebhooks";
import { chromium } from "playwright";
import { startShop } from "./local.mjs";

for (const locale of ["sk", "en"]) {
  const sk = locale === "sk";
  test(
    locale +
      " support stays private, replies preserve the right thread and stale tabs leave newer mail pending",
    async (t) => {
      const support = "info@pixea.sk",
        contact = "ema@example.invalid";
      const secret = "whsec_" + randomBytes(32).toString("base64");
      const messages = new Map();
      const { db, mail, origin, close } = await startShop({
        checkout: true,
        resendSecret: secret,
        inbound: {
          route: true,
          inbox: support,
          get: (id) => messages.get(id),
        },
      });
      t.after(close);
      const path = sk ? "/sk/objednavky/spravy" : "/en/orders/messages";
      const subject = sk
        ? "Fotky na rodinnú oslavu"
        : "Prints for a family party";
      const first = sk
        ? "Stihnete mi do piatku vytlačiť 20 fotiek?"
        : "Could you print 20 photos for me by Friday?";
      const answer = sk
        ? "Áno, fotografie môžeme pripraviť na štvrtok."
        : "Yes, we can have your photos ready on Thursday.";
      const second = sk
        ? "Ďakujem. Poprosím matný papier."
        : "Thank you. I’d like matte paper.";
      async function receive(
        text,
        address = support,
        from = contact,
        title = subject,
      ) {
        const id = crypto.randomUUID();
        const item = {
          id,
          from,
          to: [address],
          text,
          html: "<p>No raw HTML</p>",
          subject: title,
          headers: { "Authentication-Results": "mx.example; dmarc=pass" },
          message_id: "<" + id + "@example.invalid>",
          attachments: [],
        };
        messages.set(id, item);
        const payload = JSON.stringify({
          type: "email.received",
          created_at: new Date().toISOString(),
          data: {
            email_id: id,
            message_id: item.message_id,
            to: item.to,
            from,
          },
        });
        const event = "msg_" + crypto.randomUUID(),
          date = new Date();
        const result = await fetch(origin + "/api/webhooks/resend", {
          method: "POST",
          body: payload,
          headers: {
            "content-type": "application/json",
            "svix-id": event,
            "svix-timestamp": String(Math.floor(date.getTime() / 1000)),
            "svix-signature": new Webhook(secret).sign(event, date, payload),
          },
        });
        assert.equal(result.status, 200);
        return id;
      }
      await receive("https://example.invalid/private-link");
      await receive(
        sk ? "Aké formáty ponúkate?" : "What sizes can I order?",
        support,
        "martin@example.invalid",
        sk ? "Formáty fotografií" : "Print sizes",
      );
      const original = await receive(first);
      const browser = await chromium.launch({
        executablePath: process.env.CHROMIUM_PATH,
      });
      t.after(() => browser.close());
      const context = await browser.newContext({
        baseURL: origin,
        viewport: { width: sk ? 390 : 980, height: 850 },
        colorScheme: sk ? "light" : "dark",
      });
      await context.route("**/*", (route) =>
        new URL(route.request().url()).origin === origin
          ? route.continue()
          : route.abort(),
      );
      const token = crypto.randomUUID();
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
        .bind(token, Date.now() + 600000)
        .run();
      const thread = path + "?thread=" + original;
      assert.equal(
        (await context.request.get(thread, { maxRedirects: 0 })).status(),
        307,
      );
      await context.addCookies([
        { name: "authjs.session-token", value: token, url: origin },
      ]);
      const page = await context.newPage();
      const main = page.locator("main");
      const button = (name) => main.getByRole("button", { name, exact: true });
      const shot = async (name) => {
        await page.mouse.move(1, 1);
        await page.evaluate(() => document.fonts.ready);
        assert.ok(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        );
        if (process.env.MESSAGE_SHOTS)
          await main.screenshot({
            path:
              process.env.MESSAGE_SHOTS + "/" + locale + "-" + name + ".png",
            animations: "disabled",
          });
      };
      await page.goto(path);
      await main.getByText(subject, { exact: true }).waitFor();
      assert.doesNotMatch(await main.innerText(), /private-link|No raw HTML/);
      await shot("inbox");
      await main.getByText(subject, { exact: true }).click();
      await page.waitForURL(origin + thread);
      const reply = button(sk ? "Odpovedať" : "Reply");
      const next = button(sk ? "Skontrolovať" : "Review email");
      const send = button(sk ? "Odoslať e-mail" : "Send email");
      const resolved = button(sk ? "Označiť ako vybavené" : "Mark resolved");
      await reply.click();
      assert.equal(
        await main
          .getByLabel(sk ? "Predmet" : "Subject", { exact: true })
          .isEditable(),
        false,
      );
      await page.locator("textarea").fill(answer);
      await next.click();
      assert.equal(mail.length, 0);
      await send.click();
      await page
        .locator(".toast-viewport li")
        .filter({ hasText: sk ? "E-mail odoslaný." : "Email sent." })
        .waitFor();
      assert.equal(mail.length, 1);
      assert.equal(mail[0].to, contact);
      assert.equal(mail[0].subject, "Re: " + subject);
      assert.equal(
        mail[0].headers["In-Reply-To"],
        messages.get(original).message_id,
      );
      assert.equal(
        mail[0].headers.References,
        messages.get(original).message_id,
      );
      assert.match(mail[0].reply_to, /^s-[a-f0-9]{48}@pixea\.sk$/);
      assert.ok(mail[0].text.includes(answer) && mail[0].html.includes(answer));
      assert.ok(!mail[0].html.includes(first));
      const later = await receive(second + "\n\n> " + answer, mail[0].reply_to);
      await page.reload();
      await main.getByText(second, { exact: true }).waitFor();
      assert.equal(await main.getByText(answer, { exact: true }).count(), 1);
      await shot("thread");
      await reply.click();
      await page.locator("textarea").fill(sk ? "Dohodnuté." : "Of course.");
      await next.click();
      const newest = await receive(
        sk ? "Je možný osobný odber?" : "Can I collect in person?",
        mail[0].reply_to,
      );
      await send.click();
      await main
        .locator("ol")
        .getByText(sk ? "Dohodnuté." : "Of course.", { exact: true })
        .waitFor();
      assert.equal(mail.length, 2);
      assert.equal(
        mail[1].headers["In-Reply-To"],
        messages.get(later).message_id,
      );
      assert.equal(
        mail[1].headers.References,
        messages.get(original).message_id +
          " " +
          messages.get(later).message_id,
      );
      assert.equal(mail[1].reply_to, mail[0].reply_to);
      assert.deepEqual(
        (
          await db
            .prepare(
              "SELECT id FROM supportMessage WHERE threadId=? AND reviewed IS NULL",
            )
            .bind(original)
            .all()
        ).results,
        [{ id: newest }],
      );
      await resolved.click();
      await resolved.waitFor({ state: "hidden" });
      assert.equal(mail.length, 2);
      assert.equal(
        (await db.prepare("SELECT count(*) n FROM orderReply").first()).n,
        0,
      );
      await main
        .getByRole("link", { name: sk ? "Všetky správy" : "All messages" })
        .click();
      await main
        .getByRole("link", { name: sk ? "Odoslané" : "Sent", exact: true })
        .click();
      await main
        .getByRole("link", { name: sk ? "Konverzácia" : "Conversation" })
        .first()
        .click();
      await page.waitForURL(origin + thread);
      await main.getByText(first, { exact: true }).waitFor();
    },
  );
}

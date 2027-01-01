import { assignRole } from "./role-fixture.mjs";
import { accountantDownload } from "./accounting.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { leaveFiles } from "./files.mjs";
import { startShop } from "./local.mjs";
import { day } from "../src/shop/invoices/model.ts";
import { documents, issue } from "../src/shop/invoices/ledger.ts";

const shots = process.env.INVOICE_SHOTS;
async function capture(page, name, anchor) {
  await page.evaluate(() => document.fonts.ready);
  await anchor.evaluate((el) =>
    window.scrollBy(0, el.getBoundingClientRect().top - 98),
  );
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    name,
  );
  if (shots) {
    mkdirSync(shots, { recursive: true });
    await page.screenshot({
      path: shots + "/" + name + ".png",
      animations: "disabled",
    });
  }
}

for (const locale of ["sk", "en"])
  test(
    locale + " private invoices, checkout, payment, supply, credit and resend",
    async (t) => {
      const sk = locale === "sk";
      const imports = [];
      const { db, origin, mail, close } = await startShop({
        fio: async (xml) => {
          imports.push(xml);
          return "<responseImport><result><errorCode>0</errorCode><idInstruction>123</idInstruction><status>ok</status></result></responseImport>";
        },
        invoices: true,
        checkout: true,
      });
      t.after(close);
      const browser = await chromium.launch({
        executablePath: process.env.CHROMIUM_PATH,
      });
      t.after(() => browser.close());
      async function client(user, role = "customer") {
        const context = await browser.newContext({
          baseURL: origin,
          locale: sk ? "sk-SK" : "en-GB",
          viewport: sk
            ? { width: 390, height: 844 }
            : { width: 1280, height: 940 },
          colorScheme: sk ? "dark" : "light",
        });
        await context.route("**/*", (route) =>
          new URL(route.request().url()).origin === origin
            ? route.continue()
            : route.abort(),
        );
        if (user) {
          const token = crypto.randomUUID();
          await db
            .prepare(
              "INSERT INTO user(id,email,emailVerified,phone) VALUES(?,?,?,?)",
            )
            .bind(
              user,
              user + "@example.invalid",
              Date.now(),
              "+421 900 000 000",
            )
            .run();
          await assignRole(db, user, role);
          await db
            .prepare(
              "INSERT INTO session(sessionToken,userId,expires) VALUES(?,?,?)",
            )
            .bind(token, user, Date.now() + 300000)
            .run();
          await context.addCookies([
            { name: "authjs.session-token", value: token, url: origin },
          ]);
        }
        const page = await context.newPage();
        page.setDefaultTimeout(16000);
        return page;
      }
      const guest = await client();
      const customer = await client("buyer");
      const other = await client("other");
      const staff = await client("staff", "admin");
      const main = customer.locator("main");
      await customer.goto(sk ? "/sk/objednavka" : "/en/order");
      await main.locator("input[type=file]").setInputFiles({
        name: "family.jpg",
        mimeType: "image/jpeg",
        buffer: readFileSync("public/family.jpg"),
      });
      await leaveFiles(customer);
      const button = (page, name) =>
        page.getByRole("button", { name, disabled: false });
      const field = (name) => main.locator("input[name=" + name + "]");
      await button(main, sk ? "Pokračovať" : "Continue").click();
      await field("buyer").waitFor();
      await main.locator("select[name=point]").selectOption("Z001");
      await field("buyer").fill("Júlia Testová");
      assert.equal(await field("companyId").count(), 0);
      await field("billingStreet").fill("Skúšobná 3");
      await field("billingZip").fill("080 01");
      await field("billingCity").fill("Prešov");
      const section = main.locator(
        "fieldset:has(>legend:text-is('" +
          (sk ? "Fakturačné údaje" : "Billing details") +
          "'))",
      );
      await capture(customer, locale + "-private", section);
      await main.locator("input[value=courier]").check();
      await field("street").fill("Testovacia 1");
      await field("zip").fill("811 01");
      await field("city").fill("Bratislava");
      assert.equal(await field("billingCity").count(), 0);
      const separate = main.getByRole("checkbox", {
        name: sk ? "Iná fakturačná adresa" : "Different billing address",
      });
      await separate.check();
      assert.equal(await field("billingCity").inputValue(), "Prešov");
      const business = main.getByRole("checkbox", {
        name: sk ? "Nakupujem na firmu" : "Buying for a business",
      });
      await business.check();
      await field("buyer").fill("Ukážková spoločnosť, s. r. o.");
      await field("companyId").fill("00000000");
      await field("taxId").fill("0000000000");
      await field("vatId").fill("SK0000000000");
      await capture(customer, locale + "-company", section);
      await business.uncheck();
      await field("buyer").fill("Júlia Testová");
      if (sk) {
        await main.locator("input[value=zbox]").check();
        await main.locator("select[name=point]").selectOption("Z001");
      } else {
        await separate.uncheck();
        await main.locator("input[value=collection]").check();
      }
      await button(
        main,
        sk ? "Skontrolovať objednávku" : "Review order",
      ).click();
      await field("terms").check();
      await main.getByText("Júlia Testová").waitFor();
      assert.equal(await field("terms").count(), 1);
      await main
        .getByText(sk ? /Faktúru dostanete aj/ : /also receive a printed copy/)
        .waitFor();
      await capture(
        customer,
        locale + "-agreement",
        main.locator("section:has(input[name=terms])").last(),
      );
      const footer = customer.locator("footer").last();
      await footer.locator("summary").click();
      await footer.getByText(/14342\/P/).waitFor();
      await capture(customer, locale + "-seller", footer);
      await footer.locator("summary").click();
      await button(
        main,
        sk ? "Objednať s povinnosťou platby" : "Order with obligation to pay",
      ).click();
      await customer.waitForURL(sk ? "**/sk/potvrdenie/*" : "**/en/receipt/*");
      const accepted = await db
        .prepare('SELECT id,snapshot,total FROM "order"')
        .first();
      const { id, total } = accepted;
      const { billing } = JSON.parse(accepted.snapshot).checkout;
      assert.equal(billing.city, sk ? "Prešov" : "Bratislava");
      assert.equal(billing.type, "private");
      assert.equal(billing.taxId, undefined);
      const snapshot = JSON.parse(accepted.snapshot);
      assert.equal(snapshot.terms.invoiceDelivery, "pdf-and-paper-v1");
      assert.equal(snapshot.invoicePolicy, "PX-SK-1");
      const issued = () => documents(db, id);
      assert.deepEqual(await issued(), []);
      await staff.goto((sk ? "/sk/objednavky/" : "/en/orders/") + id);
      const review = staff.locator("#documents");
      if (sk) {
        await staff.getByText("Zaznamenať platbu", { exact: true }).click();
        await button(staff, /Potvrdiť prijatie prevodu/).click();
        await review.getByText(/PX-Z-/).waitFor();
      }
      await review
        .getByText(sk ? "Potvrdiť dodanie" : "Confirm supply")
        .click();
      await review.locator("input[type=date]").fill(day(Date.now()));
      await capture(staff, locale + "-supply", review);
      await button(review, sk ? /Vystaviť faktúru/ : /Issue invoice/).click();
      await review.getByRole("link", { name: /PX-F-/ }).waitFor();
      const before = await issued();
      assert.equal(before.length, sk ? 2 : 1);
      const final = before.at(-1);
      assert.equal(final.balanceCents, sk ? 0 : total);
      const printLink = review.getByRole("link", {
        name: sk ? "Otvoriť na tlač" : "Open to print",
      });
      await printLink.waitFor();
      await review
        .getByText(sk ? /priložte vytlačenú/ : /Include the printed invoice/)
        .waitFor();
      await capture(staff, locale + "-print", review);
      const printURL = await printLink.getAttribute("href");
      assert.equal((await customer.request.get(printURL)).status(), 404);
      const printable = await staff.request.get(printURL);
      assert.equal(printable.status(), 200);
      assert.match(printable.headers()["content-disposition"], /^inline;/);
      await review
        .getByText(sk ? "Znížiť sumu faktúry" : "Reduce invoice total")
        .click();
      const revised = review.locator('input[name="revised"]');
      await revised.fill((total / 100).toFixed(2));
      assert.ok(
        await review
          .getByRole("button", {
            name: sk ? "Vystaviť opravnú faktúru" : "Issue corrective invoice",
          })
          .isDisabled(),
      );
      const editTotal = (credit) =>
        revised.fill(
          ((total - credit) / 100).toFixed(2).replace(".", sk ? "," : "."),
        );
      const adjust = button(review, sk ? "Upraviť" : "Adjust");
      const postCredit = review.getByRole("button", {
        name: sk ? "Vystaviť opravnú faktúru" : "Issue corrective invoice",
      });
      const line = (index) =>
        review.locator('input[name="amount-' + index + '"]');
      await editTotal(10);
      await adjust.waitFor();
      assert.equal(await line(0).count(), 0);
      assert.equal(await postCredit.isEnabled(), true);
      await capture(
        staff,
        locale + "-default",
        review.locator("details[open]"),
      );
      if (sk) await editTotal(snapshot.lines[0].cents + 1);
      else {
        await adjust.click();
        await editTotal(100);
      }
      assert.equal(await line(0).count(), 1);
      assert.equal(await line(2).count(), Number(!sk));
      assert.equal(await postCredit.isEnabled(), false);
      await line(0).fill("10");
      assert.equal(await line(0).getAttribute("aria-invalid"), "true");
      if (sk) await editTotal(100);
      await line(0).fill(sk ? "0,10" : "0.10");
      await line(1).fill("1.00");
      await review.getByText(sk ? /Navyše/ : /Over by/).waitFor();
      assert.equal(await postCredit.isEnabled(), false);
      await line(1).fill(sk ? "0,90" : "0.50");
      if (!sk) await line(2).fill("0.40");
      assert.equal(await postCredit.isEnabled(), true);
      await review
        .locator("input[name=reason]")
        .fill(
          sk
            ? "Úprava ceny fotografií a dopravy"
            : "Print, shipping and fee adjustment",
        );
      await capture(
        staff,
        locale + "-correction",
        review.locator("details[open]"),
      );
      await button(
        review,
        sk ? "Vystaviť opravnú faktúru" : "Issue corrective invoice",
      ).click();
      await review.getByText(/PX-D-/).waitFor();
      await button(review, sk ? "Poslať znova" : "Resend")
        .first()
        .click();
      await review
        .page()
        .locator(".toast-viewport li")
        .filter({
          hasText: sk ? "Pridané na odoslanie" : "Queued for delivery",
        })
        .waitFor();
      const refund = review.locator("[data-refund]");
      if (!sk) {
        assert.equal(await refund.count(), 0);
      } else {
        await db
          .prepare(
            "INSERT INTO bankSync(source,cursor,lastSync) VALUES ('fio:complete','ok',?)",
          )
          .bind(new Date().toISOString())
          .run();
        await refund.locator("summary").click();
        await refund.locator("input[name=beneficiary]").fill("Júlia Testová");
        await refund
          .locator("input[name=iban]")
          .fill("SK31 1200 0000 1987 4263 7541");
        assert.equal(await refund.getByRole("checkbox").count(), 0);
        assert.equal(imports.length, 0);
        await capture(staff, "sk-refund", refund.locator(".."));
        await button(refund, "Skontrolovať návrh").click();
        const submit = button(refund, "Odoslať do Fio na podpis");
        await submit.waitFor();
        await capture(staff, "sk-refund-confirm", refund.locator(".."));
        await staff.reload();
        await submit.waitFor();
        assert.deepEqual(imports, []);
        await submit.click();
        await review.getByText(/Čaká na podpis/).waitFor();
        assert.equal(imports.length, 1);
        assert.match(imports[0], /<amount>1.00<\/amount>/);
        await capture(
          staff,
          "sk-refund-pending",
          review.getByText(/Čaká na podpis/).locator("../.."),
        );
        await staff.reload();
        assert.equal(await submit.count(), 0);
      }
      const all = await issued();
      assert.equal(all.length, before.length + 1);
      assert.equal(all.at(-1).originalId, final.id);
      assert.equal(all.at(-1).grossCents, -100);
      const { id: itemId, productId } = snapshot.lines[0].item;
      assert.deepEqual(all.at(-1).snapshot.allocation, {
        version: 1,
        products: [{ itemId, productId, cents: 10 }],
        deliveryCents: sk ? 90 : 50,
        paymentCents: sk ? 0 : 40,
      });
      const creditPath = "/api/invoices/" + id + "/" + all.at(-1).id;
      const creditPDF = await staff.request.get(creditPath);
      assert.equal(creditPDF.status(), 200);
      if (shots)
        writeFileSync(
          shots + "/" + locale + "-credit.pdf",
          await creditPDF.body(),
        );
      assert.equal(
        await db.prepare('SELECT paid FROM "order"').first("paid"),
        Number(sk),
      );
      const invoices = mail.filter((m) => m.subject.includes("PX-"));
      assert.equal(invoices.length, all.length + 1);
      assert.ok(
        invoices.every(
          (m) =>
            JSON.stringify(m.to).includes("buyer@example.invalid") &&
            m.attachments.length === 2,
        ),
      );
      assert.match(invoices[0].html, /#documents/);
      assert.doesNotMatch(invoices[0].html, /family.jpg|Júlia|0000000000|IBAN/);
      await db.prepare('UPDATE "order" SET photoExpires=1').run();
      const orderLink = invoices[0].text.match(/https:\/\/[^\s]+#documents/)[0];
      const path = new URL(orderLink);
      await customer.goto("about:blank");
      await customer.goto(path.pathname + path.hash);
      const history = customer.locator("#documents");
      await history.getByText(/PX-D-/).waitFor();
      await capture(customer, locale + "-documents", history);
      assert.equal(await customer.locator("[data-refund]").count(), 0);
      assert.doesNotMatch(
        await customer.content(),
        /SK311200|SK31 1200|4263 7541/,
      );
      assert.equal(await history.locator("a").count(), all.length);
      const href = await history
        .locator('a[href$="' + final.id + '"]')
        .getAttribute("href");
      for (const page of [guest, other])
        assert.equal((await page.request.get(href)).status(), 404);
      assert.equal(
        (await staff.request.get(href.replace(id, "other-order"))).status(),
        404,
      );
      const download = await customer.request.get(href);
      assert.equal(download.status(), 200);
      assert.match(download.headers()["cache-control"], /private, no-store/);
      assert.equal(
        download.headers()["content-disposition"],
        'attachment; filename="' + final.number + '.pdf"',
      );
      const bytes = await download.body();
      assert.equal(bytes.subarray(0, 5).toString(), "%PDF-");
      assert.deepEqual(await printable.body(), bytes);
      assert.deepEqual(await (await staff.request.get(href)).body(), bytes);
      assert.deepEqual(await issued(), all);
      await accountantDownload({
        staff,
        customer,
        guest,
        sk,
        all,
        db,
        bytes,
        final,
      });
      if (shots) writeFileSync(shots + "/" + locale + "-download.pdf", bytes);
      if (sk) {
        const changed = crypto.randomUUID();
        await db
          .prepare(
            `INSERT INTO "order"(id,reference,snapshot,total,email,userId) SELECT ?,'0000099999',snapshot,total,email,userId FROM "order" WHERE id=?`,
          )
          .bind(changed, id)
          .run();
        const supply = await issue(
          db,
          changed,
          { kind: "supply", supplyDate: day(Date.now()) },
          "staff",
        );
        await customer.goto("/sk/potvrdenie/" + changed);
        await customer.locator("main img[alt='PAY by square']").waitFor();
        await issue(
          db,
          changed,
          {
            kind: "correction",
            originalId: supply.id,
            previousId: supply.id,
            total: total - 50,
            allocation: {
              version: 1,
              products: [],
              deliveryCents: 50,
              paymentCents: 0,
            },
            reason: "Oprava ceny",
          },
          "staff",
        );
        await button(customer, "Skontrolovať platbu").click();
        await customer.getByText("Sumu sme upravili").waitFor();
        assert.equal(await main.locator("img[alt='PAY by square']").count(), 0);
        await staff.goto("/sk/objednavky/" + changed);
        await staff
          .getByText("Po oprave faktúry overte sumu platby.")
          .waitFor();
        assert.equal(
          await staff.getByText("Zaznamenať platbu", { exact: true }).count(),
          0,
        );
      }
    },
  );

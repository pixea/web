import { leaveFiles } from "./files.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { Response } from "miniflare";
import { scenario } from "./scenario.mjs";
import { startShop } from "./local.mjs";

const print = {
  product: "sample",
  size: [100, 150],
  options: [{ id: "finish", value: "matte" }],
};
/** The first files, all printed the same way. */
const order = (files = 2, each = 2, budget = null) => ({
  budget,
  items: [
    {
      ...print,
      files: [{ from: 1, to: files, each, landscape: null, portrait: null }],
    },
  ],
});
const product = [
  {
    id: "finish",
    name: { en: "Finish", sk: "Povrch" },
    type: "radio-card",
    required: true,
    options: ["matte", "gloss"].map((id, i) => ({
      id,
      name: { en: i ? "Glossy" : "Matte", sk: i ? "Lesklý" : "Matný" },
      price: { type: "fixed", cost: 1, margin: 20 },
    })),
  },
];

async function setup(t, locale, interpret, width, options = {}) {
  const shop = await startShop({
    interpret,
    checkout: true,
    preview: locale === "sk",
    ...options,
  });
  t.after(shop.close);
  const { db, origin } = shop;
  await db
    .prepare("UPDATE product SET configuration=? WHERE id='sample'")
    .bind(JSON.stringify(product))
    .run();
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  t.after(() => browser.close());
  const context = await browser.newContext({
    baseURL: origin,
    viewport: { width, height: 844 },
    reducedMotion: "reduce",
  });
  context.setDefaultTimeout(16000);
  const errors = [];
  context.on("weberror", (err) => errors.push(err.error().message));
  t.after(() => assert.deepEqual(errors, []));
  await context.route("**/*", (route) =>
    new URL(route.request().url()).origin === origin
      ? route.continue()
      : route.abort(),
  );
  const page = await context.newPage();
  const main = page.locator("main");
  const sk = locale === "sk";
  await page.goto(sk ? "/sk/objednavka" : "/en/order");
  const button = (name) => main.getByRole("button", { name, exact: true });
  const request = main.getByRole("textbox", {
    name: sk ? "Vaša predstava" : "Your request",
  });
  const capture = async (name) => {
    await page.evaluate(() => document.fonts.ready);
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    );
    if (process.env.PIXEA_REVIEW_EVIDENCE)
      await page.screenshot({
        path: "docs/ux/review/02/instructions/" + locale + "-" + name + ".png",
        animations: "disabled",
      });
  };
  const upload = async (
    files = ["public/design/butterfly.jpg", "public/products/canvas.jpg"],
  ) => {
    await main.locator("input[type=file]").setInputFiles(files);
    await leaveFiles(page);
  };
  /** From the suggested items to delivery. */
  const proceed = async () => {
    await main.locator(".review-item").first().waitFor();
    await main
      .getByRole("button", {
        name: sk ? "Pokračovať" : "Continue",
        disabled: false,
      })
      .click();
    await page.waitForURL(/bag=1/);
  };
  const send = () =>
    button(sk ? "Pripraviť objednávku" : "Prepare my order").click();
  const read = async () =>
    JSON.parse(
      (await db.prepare('select content from "guest-cart"').first()).content,
    ).items[0];
  return {
    ...shop,
    page,
    main,
    button,
    request,
    capture,
    upload,
    send,
    read,
    proceed,
  };
}

async function pauseTransfers(t, page) {
  let release;
  const gate = new Promise((r) => (release = r));
  t.after(() => release());
  await page.route("**/api/s3/single-part?*", async (route) => {
    if (route.request().method() === "PUT") await gate;
    await route.continue().catch(() => {});
  });
  return release;
}

for (const locale of ["sk", "en"]) {
  const sk = locale === "sk";
  test(
    locale +
      " accepted uploads open the prompt immediately, then manual settings",
    async (t) => {
      const { page, main, request, button, capture, read, upload, send } =
        await setup(
          t,
          locale,
          async () => ({ kind: "clarify", choices: [] }),
          sk ? 390 : 1280,
        );
      if (sk) {
        await page.goto(
          "/sk/objednavka/polozka/" + crypto.randomUUID() + "?productId=sample",
        );
      }
      const picker = main.getByLabel(sk ? "Vybrať súbory" : "Choose files");
      const manual = button(sk ? "Nastaviť ručne" : "Choose manually");
      async function empty() {
        await picker.waitFor({ state: "attached" });
        assert.equal(
          await main
            .locator(
              "#settings, textarea, select, [role=radio], input:not([type=file])",
            )
            .count(),
          0,
        );
        assert.equal(await manual.count(), 0);
        assert.doesNotMatch(await main.innerText(), /€|OpenAI/);
      }
      await empty();
      await main.locator('.photo[data-state="ready"]').nth(1).waitFor();
      await capture("picker");
      const release = await pauseTransfers(t, page);
      const file = "public/design/butterfly.jpg";
      const [chooser] = await Promise.all([
        page.waitForEvent("filechooser"),
        main
          .getByText(sk ? "Vybrať súbory" : "Choose files", { exact: true })
          .click(),
      ]);
      await chooser.setFiles(file);
      await request.waitFor();
      assert.equal(new URL(page.url()).hash, "#print");
      assert.equal(await request.inputValue(), sk ? "Fotografia " : "");
      await main.locator("progress").waitFor();
      await main.locator('.photo[data-state="ready"]').first().waitFor();
      // Describing the order always comes first.
      assert.equal(await manual.count(), 0);
      const bag = 'a[href$="bag=1"]';
      assert.equal(await main.locator(bag).count(), 0);
      const privacy = main.locator("summary:has(#order-privacy)");
      const note = privacy.locator("#order-privacy");
      assert.equal(
        await request.getAttribute("aria-describedby"),
        "order-privacy",
      );
      // A full sentence, in two lines at most on a phone.
      assert.ok(
        await note.evaluate(
          (el) =>
            el.offsetHeight <=
            Math.ceil(2 * parseFloat(getComputedStyle(el).lineHeight)),
        ),
      );
      assert.ok((await privacy.boundingBox()).height >= 44);
      await privacy.click();
      await main.getByText(/OpenAI/).waitFor();
      await capture("privacy");
      await privacy.press("Enter");
      await main.getByText(/OpenAI/).waitFor({ state: "hidden" });
      const draft = sk ? "Matný papier, prosím." : "Matte paper, please.";
      const copies = button(sk ? "Dve kópie" : "Two copies");
      await request.fill(draft);
      await button(sk ? "Na darček" : "A gift").click();
      assert.ok((await request.inputValue()).startsWith(draft));
      await copies.click();
      const two = sk ? "Dve kópie" : "Two copies";
      assert.equal(await request.inputValue(), draft + " " + two);
      await capture("while-uploading");
      await copies.click();
      assert.equal(await request.inputValue(), draft);
      // Opening the files again keeps the words.
      await main.getByRole("button", { name: sk ? /Súbory/ : /Files/ }).click();
      await leaveFiles(page);
      assert.equal(await request.inputValue(), draft);
      await send();
      await manual.click();
      assert.equal(await main.locator(bag).count(), 0);
      const matte = main.getByRole("radio", { name: sk ? "Matný" : "Matte" });
      await matte.click();
      await main
        .getByRole("radio", { name: sk ? "Matný" : "Matte", checked: true })
        .waitFor();
      const staged = await read();
      assert.equal(staged.files?.items.length ?? 0, 0);
      assert.equal(staged.pendingUploads.length, 1);
      assert.equal(staged.configuration[0].value, "matte");
      release();
      await main
        .getByRole("button", {
          name: sk ? "Pokračovať" : "Continue",
          disabled: false,
        })
        .waitFor();
      assert.equal((await read()).configuration[0].value, "matte");
      await button(sk ? "Upraviť fotky" : "Edit photos").click();
      await button(
        sk ? "Odstrániť butterfly.jpg" : "Remove butterfly.jpg",
      ).click();
      await empty();
      await upload([file]);
      await request.waitFor();
      await main.locator("progress").waitFor({ state: "detached" });
      await page.locator("header " + bag + ":visible").click();
      await page.waitForURL(/bag=1/);
      // Nothing goes to delivery before its settings are checked.
      await main.locator(".review-item").getByRole("alert").waitFor();
      assert.equal(
        await button(sk ? "Pokračovať" : "Continue").isDisabled(),
        true,
      );
    },
  );

  test(
    locale + " a clear request becomes items that stay editable after delivery",
    async (t) => {
      const calls = [];
      const {
        main,
        button,
        request,
        capture,
        upload,
        send,
        read,
        page,
        proceed,
      } = await setup(
        t,
        locale,
        async (payload) => {
          calls.push(payload);
          return { kind: "direct", choices: [order()] };
        },
        sk ? 390 : 1240,
        { checkout: false, preview: true },
      );
      await upload();
      await request.waitFor();
      await main.locator("progress").waitFor({ state: "detached" });
      await page.waitForLoadState("networkidle");
      await capture("start");
      await button(sk ? "2× z každej" : "Two of each").click();
      assert.equal(calls.length, 0);
      const words = sk
        ? "Z každej dve matné fotky 10 × 15 cm."
        : "Two matte 10 × 15 cm prints of each.";
      await request.fill(words);
      await send();
      await main.locator(".review-item").waitFor();
      await main.getByText(words, { exact: true }).waitFor();
      await capture("choice");
      assert.equal(calls.length, 1);
      const sent = JSON.parse(calls[0].input);
      assert.equal(sent.count, 2);
      assert.equal(sent.request, words);
      assert.equal(calls[0].model, "gpt-6-luna");
      assert.equal(calls[0].reasoning.effort, "low");
      assert.equal(calls[0].store, false);
      assert.equal(calls[0].text.format.strict, true);
      assert.doesNotMatch(
        calls[0].input,
        /\.jpg|margin|formula|cost|s3Key|cartId|http|@|metadata|original\//i,
      );
      assert.equal((await read()).needsConfirmation, true);
      await proceed();
      await main.locator("input[name=phone]:enabled").waitFor();
      assert.match(
        await main.locator('[aria-current="step"]').innerText(),
        sk ? /Dodanie/ : /Delivery/,
      );
      // The delivery step names the prints and leaves the photos out.
      assert.equal(await main.locator(".photo:visible").count(), 0);
      // The price stays clear of the button, also on a small phone.
      for (const width of sk ? [360, 390] : [1240]) {
        await page.setViewportSize({ width, height: 844 });
        const total = main.locator("form p.text-2xl:visible").last();
        const next = main.locator("form button[type=submit]");
        const [price, action] = [
          await total.evaluate((el) => {
            const range = document.createRange();
            range.selectNodeContents(el);
            return range.getBoundingClientRect().right;
          }),
          (await next.boundingBox()).x,
        ];
        assert.ok(price <= action, `${price} overlaps ${action} at ${width}`);
      }
      await capture("delivery");
      const item = await read();
      assert.equal(item.configuration[0].value, "matte");
      assert.deepEqual(
        item.files.items.map((f) => f.pieces),
        [2, 2],
      );
      assert.equal(item.price, 8);
      assert.equal(item.needsConfirmation, undefined);
      await main
        .getByRole("link", { name: sk ? "Upraviť položku" : "Edit item" })
        .click();
      await main
        .getByRole("radio", { name: sk ? "Matný" : "Matte", checked: true })
        .waitFor();
      assert.equal(calls.length, 1);
    },
  );
}

for (const preview of [true, false]) {
  test(
    preview
      ? "sample rates allow preview review but never submission"
      : "unapproved terms keep checkout paused in production",
    async (t) => {
      const { main, db, upload, request, send, button, proceed } = await setup(
        t,
        "en",
        async () => ({ kind: "direct", choices: [order(1)] }),
        390,
        { preview, checkout: false, drafts: false },
      );
      await upload(["public/family.jpg"]);
      await request.fill("Two matte prints");
      await send();
      await proceed();
      if (!preview) {
        await main.getByText(/Ordering is unavailable/).waitFor();
        assert.equal(await main.locator("input[name=email]").count(), 0);
        return;
      }
      await main.getByText(/Delivery prices are examples/).waitFor();
      await main
        .locator("input[name=email]:enabled")
        .fill("buyer@example.invalid");
      await main.locator("input[name=phone]").fill("+421 900 000 000");
      await main.locator("input[value=zbox]").check();
      await main.locator('input[autocomplete="name"]').fill("Test Buyer");
      await main.locator("select[name=point]").selectOption("1");
      await button("Review order").click();
      await main.getByRole("checkbox").check();
      assert.equal(
        await button("Order with obligation to pay").isDisabled(),
        true,
      );
      await main
        .locator("form:has(input[name=terms])")
        .evaluate((form) => form.requestSubmit());
      assert.equal(
        await db.prepare('select count(*) n from "order"').first("n"),
        0,
      );
    },
  );
}

test("choosing one idea leaves other items unconfirmed and invalidates older ideas", async (t) => {
  let calls = 0;
  const { page, main, button, request, send, read } = await setup(
    t,
    "en",
    async () =>
      ++calls === 1
        ? { kind: "clarify", choices: [] }
        : { kind: calls === 2 ? "idea" : "direct", choices: [order(1)] },
    390,
  );
  const newItem = () =>
    "/en/order/item/" + crypto.randomUUID() + "?productId=sample";
  await page.goto(newItem());
  await main
    .locator("input[type=file]")
    .setInputFiles(["public/family.jpg", "README.md"]);
  const refusal = main.getByRole("alert").filter({ hasText: "README.md" });
  await refusal.getByRole("button", { name: "Close" }).click();
  await refusal.waitFor({ state: "hidden" });
  await leaveFiles(page);
  await request.fill("Something nice");
  await send();
  await button("Choose manually").click();
  await main.getByRole("radio", { name: "Glossy" }).click();
  await main
    .getByRole("button", { name: "Continue", disabled: false })
    .waitFor();
  await main.locator("summary", { hasText: "More options" }).click();
  await button("Describe my order").click();
  await request.fill("Two matte prints");
  await send();
  const choose = button("Choose this");
  await choose.waitFor();

  const other = await page.context().newPage();
  await other.goto(newItem());
  await other
    .locator("main input[type=file]")
    .setInputFiles("public/design/butterfly.jpg");
  await leaveFiles(other);
  await other
    .getByRole("textbox", { name: "Your request" })
    .fill("Two matte prints");
  await other.getByRole("button", { name: "Prepare my order" }).click();
  await other.locator(".review-item").nth(1).waitFor();
  await other.getByText("Check and confirm your print settings.").waitFor();
  assert.equal(
    await other
      .getByRole("button", { name: "Continue", exact: true })
      .isDisabled(),
    true,
  );

  await choose.click();
  await main.getByText(/selection or price changed/).waitFor();
  const first = await read();
  assert.equal(first.needsConfirmation, true);
  assert.equal(first.configuration[0].value, "gloss");
});

test("clarification and a failed interpretation keep words editable and out of pricing", async (t) => {
  let requests = 0;
  const { page, main, button, request, upload, send, read, capture, db, mail } =
    await setup(
      t,
      "en",
      async () =>
        ++requests === 1
          ? { kind: "quantity", choices: [] }
          : Response.json(
              { error: { code: "insufficient_quota" } },
              { status: 429 },
            ),
      390,
    );
  await upload();
  await request.fill("Two copies");
  await main.locator("progress").waitFor({ state: "detached" });
  await send();
  await main.getByText(/How many copies/).waitFor();
  assert.equal((await read()).files.items[0].pieces, 1);
  await capture("clarify");
  const words = "Two glossy copies of each.";
  await request.fill(words);
  await send();
  await main.getByText(/We saved your request/).waitFor();
  await capture("manual");
  assert.equal((await read()).comment, words);
  await page.reload();
  await main.getByText(words, { exact: true }).waitFor();
  await button("Edit").click();
  const note = main.getByRole("textbox", { name: "Order comment" });
  const edited = "Pack photos separately.";
  await note.fill(edited);
  await button("Save comment").click();
  await main.getByText(edited, { exact: true }).waitFor();
  await main.getByRole("radio", { name: "Matte" }).click();
  const confirm = button("Continue");
  await confirm.click();
  await page.waitForURL(/bag=1/);
  assert.equal((await read()).price, 4);
  assert.equal(requests, 2);
  const bag = new URL(page.url());
  await page.goto(
    "/en/auth?redirect=" + encodeURIComponent(bag.pathname + bag.search),
  );
  await page.waitForURL(/\/en\/auth\?/);
  const submit = main.locator(
    "form:has(input:not([type=hidden])) button[type=submit]",
  );
  await main.locator("input[type=email]").fill("print-notes@example.invalid");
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
  await main
    .getByText(/Pack photos separately/)
    .first()
    .waitFor();
  await main.locator("input[name=phone]").fill("+421 900 000 000");
  await main.locator("input[value=zbox]").check();
  await main.locator("select[name=point]").selectOption("Z001");
  await button("Review order").click();
  await main.getByRole("checkbox").check();
  await button("Order with obligation to pay").click();
  await page.waitForURL(/\/en\/receipt\//);
  const { snapshot } = await db.prepare('select snapshot from "order"').first();
  assert.equal(snapshot.split(edited).length, 2);
  const { lines } = JSON.parse(snapshot);
  assert.equal(lines[0].item.comment, edited);
  assert.equal(lines[0].cents, 400);
  assert.equal(lines[0].item.configuration[0].value, "matte");
});

test("manual works immediately without a model and can clear a comment", async (t) => {
  const { page, main, request, button, read, upload } = await setup(
    t,
    "en",
    undefined,
    320,
  );
  await upload();
  const more = main.locator("summary", { hasText: "More options" });
  await more.click();
  await button("Add a comment").click();
  assert.equal(await request.count(), 0);
  await main.getByRole("textbox", { name: "Order comment" }).fill("Leave flat");
  await button("Save comment").click();
  await main.getByText("Leave flat", { exact: true }).waitFor();
  await button("Edit").waitFor();
  await main
    .locator('[role="progressbar"]')
    .first()
    .waitFor({ state: "detached" });
  assert.equal((await read()).comment, "Leave flat");
  await page.reload();
  await button("Edit").click();
  await button("Remove comment").click();
  await more.click();
  await button("Add a comment").waitFor();
  assert.equal((await read()).comment, undefined);
});

test("going back to the files ignores a late reply and keeps the words", async (t) => {
  let finish, submitted;
  const response = new Promise((r) => (finish = r));
  const call = new Promise((r) => (submitted = r));
  const { page, main, request, upload, send, read } = await setup(
    t,
    "sk",
    async () => {
      submitted();
      await response;
      return { kind: "direct", choices: [order()] };
    },
    375,
  );
  await upload();
  await request.fill("Z každej dve");
  await send();
  await call;
  await main.getByRole("button", { name: "Späť", exact: true }).click();
  await main.locator("#files").waitFor();
  finish();
  await page.waitForLoadState("networkidle");
  await main.getByText(/uložen|Nahrané/i).waitFor({ state: "detached" });
  assert.equal(await main.locator("#files li").count(), 2);
  await leaveFiles(page);
  assert.equal(await request.inputValue(), "Z každej dve");
  const item = await read();
  assert.equal(item.files.items[0].pieces, 1);
  assert.equal(item.needsConfirmation, true);
});

for (const locale of ["sk", "en"]) {
  const sk = locale === "sk";
  test(
    locale +
      " 80 originals remain editable during a stalled upload and an unavailable model",
    async (t) => {
      const calls = [];
      const { main, button, request, capture, upload, send, read, page } =
        await setup(
          t,
          locale,
          async (payload) => {
            calls.push(payload);
            return new Response(null, { status: 504 });
          },
          sk ? 390 : 1240,
        );
      let release;
      const gate = new Promise((r) => (release = r));
      t.after(() => release());
      let transfers = 0;
      await page.route("**/api/s3/single-part?*", async (route) => {
        if (route.request().method() === "PUT" && ++transfers > 18) await gate;
        await route.continue().catch(() => {});
      });
      const image = await page.evaluate(() => {
        const canvas = document.createElement("canvas");
        canvas.width = 180;
        canvas.height = 120;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#447da7";
        ctx.fillRect(0, 0, 180, 120);
        return canvas.toDataURL("image/jpeg").split(",")[1];
      });
      const { readFileSync } = await import("node:fs");
      await upload(
        Array.from({ length: 80 }, (_, i) => ({
          name: "photo-" + (i + 1) + ".jpg",
          mimeType: "image/jpeg",
          buffer:
            i < 4
              ? readFileSync(
                  "public/" +
                    [
                      "design/butterfly.jpg",
                      "family.jpg",
                      "products/canvas.jpg",
                      "products/custom.jpg",
                    ][i],
                )
              : Buffer.from(image, "base64"),
        })),
      );
      const words = sk
        ? "Z každej dve lesklé fotky."
        : "Two glossy copies of each.";
      await request.fill(words);
      await main
        .getByText(sk ? "Nahrané 18 z 80" : "18 of 80 uploaded")
        .waitFor({ timeout: 80000 });
      await capture("upload");
      await send();
      await request.waitFor({ state: "detached" });
      await main.getByText(words, { exact: true }).waitFor();
      assert.equal(calls.length, 1);
      assert.equal(JSON.parse(calls[0].input).count, 80);
      const staged = await read();
      assert.equal(staged.pendingUploads.length, 62);
      assert.equal(staged.comment, words);
      assert.equal(staged.configuration[0].value, "");
      await main.getByRole("radio", { name: sk ? "Matný" : "Matte" }).click();
      release();
      const confirm = main.getByRole("button", {
        name: sk ? "Pokračovať" : "Continue",
        disabled: false,
      });
      await confirm.waitFor({ timeout: 170000 });
      await confirm.click();
      await page.waitForURL(/bag=1/);
      const line = await read();
      assert.equal(line.price, 160);
      assert.equal(line.comment, words);
      assert.equal(line.files.items.length, 80);
      assert.equal(
        line.files.items.every((file) => file.pieces === 1),
        true,
      );
      assert.equal(line.configuration[0].value, "matte");
      assert.equal(calls.length, 1);
      assert.equal(
        await button(sk ? "Nastaviť ručne" : "Choose manually").count(),
        0,
      );
    },
  );
}

test("ideas respect the print budget and a changed price needs a new review", async (t) => {
  let calls = 0;
  const { main, button, request, capture, upload, send, read, db, proceed } =
    await setup(
      t,
      "sk",
      async () => {
        calls++;
        return {
          kind: "idea",
          choices: [order(2, 4, 1000), order(2, 2, 1000), order(2, 1, 1000)],
        };
      },
      375,
    );
  await upload();
  await request.fill("Kontakt test@example.invalid");
  await send();
  await main.getByText(/odstráňte kontaktné údaje/).waitFor();
  assert.equal(calls, 0);
  await request.fill("Niečo pre mamu do kuchyne do 10 €");
  await send();
  await main.getByText(/· 4 výtlačky/).waitFor();
  await main.getByText(/· 2 výtlačky/).waitFor();
  assert.equal(await button("Vybrať").count(), 2);
  await capture("idea");
  await db
    .prepare(`update product set pricing='{"formula":"files.totalPieces * 3"}'`)
    .run();
  await button("Vybrať").first().click();
  await main.getByText(/cena sa zmenili/).waitFor();
  assert.equal((await read()).configuration[0].value, "");
  assert.equal((await read()).needsConfirmation, true);
  assert.equal(calls, 1);
  await send();
  await button("Vybrať").click();
  await proceed();
  assert.equal((await read()).price, 6);
  assert.equal(calls, 2);
});

test("an example submitted before the first byte applies to the whole selection once", async (t) => {
  const calls = [];
  const { page, main, button, request, upload, send, read, proceed } =
    await setup(
      t,
      "en",
      async (body) => {
        calls.push(body);
        return { kind: "direct", choices: [order()] };
      },
      320,
    );
  const release = await pauseTransfers(t, page);
  await upload();
  await button("Two of each").click();
  assert.equal(calls.length, 0);
  assert.equal(await request.inputValue(), "Two of each");
  await send();
  const status = main.getByRole("status");
  // Every step is listed at once. Only the current one is not hidden.
  await status
    .locator("li:not([aria-hidden])")
    .getByText("Waiting for your photos to upload")
    .waitFor();
  assert.equal(await main.locator('.orb[data-state="working"]').count(), 1);
  assert.equal(JSON.parse(calls[0].input).geometry.unknown, 2);
  assert.equal((await read()).pendingUploads.length, 2);
  release();
  await main.getByText("4 prints", { exact: true }).waitFor();
  await proceed();
  assert.equal(calls.length, 1);
  assert.equal((await read()).price, 8);
});

test("a request waits for the last upload to be confirmed", async (t) => {
  const { page, request, upload, send, main, read } = await setup(
    t,
    "en",
    async () => ({ kind: "direct", choices: [order()] }),
    390,
  );
  // The server attaches both photos at once. The browser hears about both
  // when it confirms the first, while the second confirmation is on its way.
  let confirmed = 0;
  let release;
  const gate = new Promise((r) => (release = r));
  t.after(() => release());
  await page.route("**/*", async (route) => {
    const call = route.request();
    if (call.method() === "POST" && call.postData()?.includes('"s3Key"')) {
      if (++confirmed === 1)
        while ((await read()).files?.items.length !== 2)
          await new Promise((r) => setTimeout(r, 50));
      else await gate;
    }
    await route.fallback();
  });
  await upload();
  await request.fill("Two matte prints of each.");
  await send();
  await main.locator("progress").waitFor({ state: "detached" });
  // Long enough for a request that doesn't wait to go out.
  await page.waitForTimeout(1000);
  release();
  await main.locator(".review-item").waitFor();
  assert.equal(confirmed, 2);
  assert.equal(await main.getByText(/selection or price changed/i).count(), 0);
});

test("the protected order rehearsal reaches delivery without placing an order", async (t) => {
  const { page, origin, read, db } = await setup(
    t,
    "en",
    async () => ({ kind: "direct", choices: [order(1)] }),
    1280,
    { preview: true, checkout: false },
  );
  const result = await scenario(
    { page, context: page.context() },
    { origin, suite: "order" },
  );
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal((await read()).files.items[0].pieces, 2);
  assert.equal(
    await db.prepare('select count(*) n from "order"').first("n"),
    0,
  );
});

test("the editor sends bounded order timings without customer fields", async (t) => {
  const { page, origin, request, upload, send, proceed } = await setup(
    t,
    "en",
    async () => ({ kind: "direct", choices: [order()] }),
    390,
  );
  const url = origin + "/api/order-timing";
  const samples = [];
  page.on("response", (response) => {
    if (response.url() === url)
      samples.push({
        status: response.status(),
        ...response.request().postDataJSON(),
      });
  });
  const received = (stage) =>
    page.waitForResponse(
      (r) => r.url() === url && r.request().postDataJSON().stage === stage,
    );
  const examples = received("examples");
  const completed = received("upload");
  await upload();
  await Promise.all([examples, completed]);
  await request.fill("Two matte prints for my secret birthday party");
  const visible = received("offer");
  await send();
  await visible;
  await proceed();
  await page.waitForLoadState("networkidle");
  for (const stage of [
    "examples",
    "upload",
    "endpoint",
    "quote",
    "offer",
    "applied",
    "assisted_complete",
  ]) {
    const rows = samples.filter((r) => r.stage === stage);
    assert.equal(rows.length, 1, JSON.stringify(samples));
    const { ms, ...fields } = rows[0];
    assert.deepEqual(fields, { stage, count: 2, locale: "en", status: 204 });
    if (stage === "applied" || stage === "assisted_complete")
      assert.equal(ms, undefined);
    else assert.ok(Number.isInteger(ms) && ms >= 0);
  }
  assert.equal(
    samples.some((s) => s.stage === "after_upload"),
    false,
  );
  const post = (data, source = origin) =>
    page.request
      .post(url, {
        headers: { origin: source },
        data,
      })
      .then((r) => r.status());
  const event = { locale: "sk", count: 2, stage: "offer", ms: 3100 };
  assert.equal(await post(event, "https://other.invalid"), 403);
  assert.equal(await post({ ...event, comment: "secret" }), 400);
  assert.equal(await post({ ...event, stage: "openai" }), 400);
  assert.equal(await post({ ...event, text: "x".repeat(900) }), 413);
});

test("the order waits until every photo in the bag is confirmed", async (t) => {
  const { page, main, button, upload, send, read, db } = await setup(
    t,
    "en",
    async () => ({ kind: "direct", choices: [order()] }),
    390,
  );
  const saved = async () =>
    JSON.parse(
      await db.prepare('select content from "guest-cart"').first("content"),
    ).saved;
  // The server has both photos before the browser confirms the first, and
  // the second confirmation is slow.
  let release, stored;
  const held = new Promise((r) => (release = r));
  const both = new Promise((r) => (stored = r));
  t.after(() => release());
  let transfers = 0;
  page.on("response", (response) => {
    if (
      response.request().method() === "PUT" &&
      response.url().includes("/api/s3/single-part") &&
      ++transfers === 2
    )
      stored();
  });
  let confirmations = 0;
  let version;
  await page.route("**/en/order*", async (route) => {
    if (route.request().postData()?.includes("s3Key")) {
      if (++confirmations === 1) {
        await both;
        version = await saved();
      } else await held;
    }
    await route.continue().catch(() => {});
  });
  await upload();
  await button("Two of each").click();
  await send();
  await main
    .getByRole("status")
    .locator("li:not([aria-hidden])")
    .getByText("Checking sizes and price")
    .waitFor();
  await page.waitForTimeout(700);
  // Confirming a photo the bag already has leaves its version alone.
  assert.ok(version);
  assert.equal(await saved(), version);
  const { needsConfirmation, files, pendingUploads } = await read();
  assert.deepEqual(
    [needsConfirmation, files.items.length, pendingUploads.length],
    [true, 2, 0],
  );
  assert.doesNotMatch(page.url(), /step=print/);
  release();
  await main.getByText("4 prints", { exact: true }).waitFor();
});

test("files can be added later, follow-ups change the items and every step leads back", async (t) => {
  const calls = [];
  const third = order();
  third.items[0].files[0] = { ...third.items[0].files[0], from: 3, to: 3 };
  const replies = [order(), third, order(3, 1)];
  const { page, main, button, request, upload, send, proceed, db, origin } =
    await setup(
      t,
      "en",
      async (body) => {
        calls.push(JSON.parse(body.input));
        return { kind: "direct", choices: [replies.shift()] };
      },
      390,
    );
  const cart = async () =>
    JSON.parse(
      await db.prepare('select content from "guest-cart"').first("content"),
    );
  await upload();
  // Every layer is round by itself, so the dot never depends on clipping.
  assert.deepEqual(
    await main.locator(".orb-ink").evaluate((ball) => {
      const width = ball.offsetWidth;
      return [ball, ...ball.querySelectorAll("i")].map(
        (layer) =>
          layer.offsetWidth === width &&
          layer.offsetHeight === width &&
          getComputedStyle(layer).borderRadius === "50%",
      );
    }),
    [true, true, true, true],
  );
  await button("Two of each").click();
  await send();
  await main.getByText("4 prints", { exact: true }).waitFor();
  await proceed();
  // Back at the bottom leads to the items, and Files at the top to the files.
  await main.getByRole("link", { name: "Back", exact: true }).click();
  await page.waitForURL(/step=print/);
  await main.getByRole("link", { name: "Add files" }).click();
  await page.waitForURL(/step=files/);
  await main.locator("#files li").nth(1).waitFor();
  await main.locator("input[type=file]").setInputFiles("public/family.jpg");
  await request.waitFor();
  await main.getByRole("button", { name: /Files/ }).click();
  await main.locator("#files li").nth(2).waitFor();
  // A new file has the next number and only it is described.
  assert.deepEqual(
    await main
      .locator("#files li")
      .evaluateAll((all) => all.map((li) => li.innerText.match(/^\d+/)?.[0])),
    ["1", "2", "3"],
  );
  await leaveFiles(page);
  await request.waitFor();
  await main.getByRole("link", { name: "Back", exact: true }).click();
  await page.waitForURL(/step=print/);
  // The unfinished item can't slip through to delivery.
  assert.equal(await button("Continue").isDisabled(), true);
  assert.equal((await cart()).items.length, 2);
  await page.goto(origin + "/en/order?step=files");
  await main.locator("#files li").nth(2).waitFor();
  await leaveFiles(page);
  await request.fill("The new one twice");
  await send();
  await main.locator(".review-item").nth(1).waitFor();
  assert.deepEqual(calls[1].files, [[3, 3]]);
  // Before its scripts arrive the page keeps typed words and takes no taps.
  let release;
  const gate = new Promise((r) => (release = r));
  t.after(() => release());
  const scripts = "**/_next/static/**/*.js*";
  await page.route(scripts, async (route) => {
    await gate;
    await route.continue().catch(() => {});
  });
  await page.reload({ waitUntil: "commit" });
  await main.locator(".review-item").nth(1).waitFor();
  assert.equal(await button("Continue").isDisabled(), true);
  await main
    .getByRole("textbox", { name: "Anything else to change?" })
    .fill("One of each");
  release();
  await main.getByRole("button", { name: "Change", disabled: false }).waitFor();
  await page.unroute(scripts);
  assert.equal(calls[1].current, undefined);
  // A follow-up starts from what is already there.
  const change = main.getByRole("textbox", {
    name: "Anything else to change?",
  });
  await change.fill("One of each");
  await button("Change").click();
  await main.getByText("3 prints", { exact: true }).waitFor();
  assert.equal(calls[2].current.length, 2);
  const { items, request: described } = await cart();
  assert.equal(items.length, 1);
  assert.equal(items[0].files.items.length, 3);
  assert.match(described.text, /The new one twice\s+One of each/);
  // Copies change right on the item.
  await main.getByRole("button", { name: /^Edit, / }).click();
  await main.getByRole("button", { name: /^More copies/ }).click();
  await main.getByText("6 prints", { exact: true }).waitFor();
  await proceed();
  assert.equal((await cart()).items[0].price, 12);
});

test("site drags stay out of an order, external files join the numbered draft", async (t) => {
  const { main, page, request, upload, read } = await setup(
    t,
    "en",
    async () => ({ kind: "clarify", choices: [] }),
    1024,
  );
  await upload(["public/family.jpg"]);
  await main.locator("progress").waitFor({ state: "detached" });
  await main.getByText("What can we make?").click();
  await main.locator(".catalog-print[data-material=paper]").waitFor();
  await request.fill("Photo print ");
  await main
    .locator("details button")
    .filter({ hasText: "Photo print" })
    .click();
  assert.equal(await request.inputValue(), "Photo print");
  await request.fill("10x15");
  const drop = (internal) =>
    page.evaluate(async (internal) => {
      const dataTransfer = new DataTransfer();
      const source = document.querySelector(".catalog-print img");
      const file = await (await fetch("/design/dog.jpg")).blob();
      dataTransfer.items.add(
        new File([file], "dog.jpg", { type: "image/jpeg" }),
      );
      const drag = (target, type) =>
        target.dispatchEvent(
          new DragEvent(type, {
            dataTransfer,
            bubbles: true,
            cancelable: true,
          }),
        );
      if (internal) drag(source, "dragstart");
      drag(document.body, "dragenter");
      drag(document.body, "drop");
      if (internal) drag(source, "dragend");
    }, internal);
  await drop(true);
  await drop(false);
  await main.locator('img[alt="dog.jpg"]').first().waitFor();
  await main.locator("progress").waitFor({ state: "detached" });
  assert.equal(await request.inputValue(), "10x15");
  assert.deepEqual(
    (await read()).files.items.map((f) => f.name),
    ["family.jpg", "dog.jpg"],
  );
});

test("an oversized guest upload offers sign-in without advancing", async (t) => {
  const { main, page } = await setup(t, "en", undefined, 390);
  await main.locator("input[type=file]").evaluate((input) => {
    const transfer = new DataTransfer();
    transfer.items.add(
      new File([new Uint8Array(33 * 1024 * 1024)], "large.jpg", {
        type: "image/jpeg",
      }),
    );
    input.files = transfer.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  const alert = main.getByRole("alert");
  await alert.getByRole("link", { name: "Sign in" }).waitFor();
  assert.match(await alert.innerText(), /large.jpg.*32 MB.*10 GB/s);
  assert.equal(new URL(page.url()).hash, "");
});

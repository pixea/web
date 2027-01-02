import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { purchase } from "./purchase.mjs";

async function attempt(origin, page, version, policy) {
  const manifest = JSON.parse(
    readFileSync(".next/server/server-reference-manifest.json", "utf8"),
  );
  const [action] = Object.entries(manifest.node).find(
    ([, v]) => v.exportedName === "saveFeedbackPolicy",
  );

  const response = await page.request.post("/en/rewards", {
    headers: {
      "next-action": action,
      "content-type": "text/plain;charset=UTF-8",
      accept: "text/x-component",
      origin,
    },
    data: JSON.stringify([version, policy]),
  });
  assert.equal(response.status(), 200);
  return response.text();
}

test("verified feedback and reward checkout survive changed offers and lost responses", async (t) => {
  const { db, origin, mf, admin, customer, errors, shot } = await purchase(
    t,
    process.env.REWARD_SHOTS,
    { pricingTests: true },
  );
  const staff = admin.locator("main");
  const shop = customer.locator("main");
  const settings = () => db.prepare("SELECT * FROM feedbackPolicy").first();
  const mode = staff.locator("select[name=mode]");
  const save = async () => {
    await staff.getByRole("button", { name: "Save", exact: true }).click();
    await staff.getByRole("button", { name: "Saved", exact: true }).waitFor();
  };
  await admin.goto("/en/orders");
  await shot(admin, "queue");
  await admin.getByRole("link", { name: "Rewards", exact: true }).click();
  assert.equal(await mode.inputValue(), "off");
  await shot(admin, "off");
  assert.equal(await settings(), null);
  for (const path of ["/en/rewards", "/sk/odmeny"])
    assert.equal(
      (await customer.request.get(path, { maxRedirects: 0 })).status(),
      307,
    );
  const policy = { mode: "fixed", rates: "10", minimum: "12.50" };
  assert.match(await attempt(origin, customer, 0, policy), /forbidden/);
  assert.match(
    await attempt(origin, admin, 0, { ...policy, rates: "101" }),
    /invalid/,
  );
  assert.equal(await settings(), null);
  await mode.selectOption("random");
  await staff.locator("input[name=rates]").fill("5, 5");
  await staff.getByRole("button", { name: "Save" }).click();
  await admin.locator('.toast-viewport li[data-type="error"]').waitFor();
  await staff.locator("input[name=rates]").fill("5, 10");
  await staff.locator("input[name=minimum]").fill("12.50");
  await save();
  assert.deepEqual(JSON.parse((await settings()).rates), [5, 10]);
  assert.match(await attempt(origin, admin, 0, policy), /stale/);
  await admin.goto("/sk/objednavky");
  await shot(admin, "queue-sk", 390);
  await admin.getByRole("button", { name: "Menu", exact: true }).click();
  await admin.getByRole("link", { name: "Odmeny", exact: true }).click();
  await mode.waitFor();
  await shot(admin, "random-sk", 390);
  await staff.locator("summary").click();
  async function compare() {
    const inputs = staff.locator("details input");
    for (const [i, value] of ["100", "60", "50", "10"].entries())
      await inputs.nth(i).fill(value);
    const rows = staff.locator("details tbody tr");
    assert.match(await rows.first().innerText(), /80[.,]00.*72[.,]00/);
    assert.match(await rows.last().innerText(), /75[.,]00.*67[.,]50/);
  }
  await compare();
  await shot(admin, "comparison-sk", 390);
  await admin.goto("/en/rewards");
  await mode.selectOption("fixed");
  await staff.locator("input[name=rates]").fill("10");
  await save();
  assert.equal((await settings()).minimum, 1250);
  await shot(admin, "fixed");
  await staff.locator("summary").click();
  await compare();
  await shot(admin, "comparison");

  const item = {
    id: "prints",
    productId: "sample",
    size: { dimensions: [100, 150] },
    configuration: [],
    files: {
      items: [
        {
          id: "file",
          name: "Lake.jpg",
          s3Key: "test/lake",
          pieces: 5,
          size: 4,
          hasThumbnail: false,
        },
      ],
      pieces: 1,
    },
  };
  const snapshot = {
    total: 1250,
    deliveryFee: 250,
    paymentFee: 0,
    destination: "Z-BOX 01",
    locale: "en",
    checkout: {
      payment: "transfer",
      delivery: "zbox",
      phone: "+421 900 000 000",
    },
    lines: [
      {
        item,
        name: { en: "Photo print", sk: "Fotografia" },
        options: { en: [], sk: [] },
        quantity: 5,
        perPhoto: true,
        cents: 1000,
      },
    ],
  };
  for (const [id, reference] of [
    ["first", "4567890123"],
    ["second", "4567890124"],
  ])
    await db
      .prepare(
        `INSERT INTO "order" (id,reference,email,status,userId,total,snapshot,paid)
      VALUES (?,?,'customer@example.invalid','delivered','customer',1250,?,1)`,
      )
      .bind(id, reference, JSON.stringify(snapshot))
      .run();
  const respond = async (id) => {
    await customer.goto("/en/receipt/" + id);
    await shop
      .locator("textarea[name=response]")
      .fill("The print was darker than expected.");
    await shop.locator("input[name=publish]").check();
    await shop.getByRole("button", { name: "Share feedback" }).click();
    await shop.getByText("Thank you for your feedback.").waitFor();
  };
  await respond("first");
  await shop.getByText(/You earned 10%/).waitFor();
  await shot(customer, "earned");
  await staff.locator("input[name=rates]").fill("15");
  await save();
  await customer.goto("/sk/potvrdenie/first");
  await shop.getByText(/Získali ste zľavu 10/).waitFor();
  await shot(customer, "earned-sk", 390);
  assert.equal(await shop.locator("textarea[name=response]").count(), 0);
  const bucket = await mf.getR2Bucket("PHOTOS");
  await bucket.put("original/test/lake", "jpeg");
  await db
    .prepare("UPDATE user SET cart=? WHERE id='customer'")
    .bind(
      JSON.stringify({
        id: crypto.randomUUID(),
        saved: new Date().toISOString(),
        items: [item],
      }),
    )
    .run();
  const review = shop.getByRole("button", { name: "Review order" });
  const place = shop.getByRole("button", {
    name: "Order with obligation to pay",
  });
  await customer.goto("/en/order?bag=1");
  await shop.getByText(/Feedback discount · 10%/).waitFor();
  await shop.locator("select[name=point]").selectOption("Z001");
  await review.click();
  await shop.getByRole("checkbox").check();
  await place.waitFor();
  const other = await customer.context().newPage();
  await other.goto("/en/receipt/second");
  await other.locator("textarea[name=response]").fill("Thank you");
  await other.locator("input[name=publish]").check();
  await other.getByRole("button", { name: "Share feedback" }).click();
  await other.getByText(/You earned 15%/).waitFor();
  await other.close();
  await mode.selectOption("off");
  await save();
  assert.equal((await settings()).rates, "[]");
  await place.click();
  await review.waitFor();
  await shop.getByText(/Feedback discount · 15% of €10.00/).waitFor();
  assert.match(await shop.innerText(), /11\.00/);
  assert.equal(
    await db.prepare('SELECT count(*) n FROM "order"').first("n"),
    2,
  );
  await shot(customer, "bag", 390);
  await review.click();
  await shop.getByRole("checkbox").check();
  await place.waitFor();
  await shot(customer, "review");
  let dropped = false;
  await customer.route("**/*", async (route) => {
    const request = route.request();
    if (
      !dropped &&
      request.method() === "POST" &&
      request.headers()["next-action"]
    ) {
      dropped = true;
      const response = await route.fetch();
      assert.equal(response.status(), 200);
      return route.abort("connectionreset");
    }
    return route.fallback();
  });
  await place.click();
  await customer.waitForURL("**/en/receipt/*");
  const accepted = await db
    .prepare('SELECT * FROM "order" WHERE checkoutKey IS NOT NULL')
    .first();
  assert.ok(dropped && accepted);
  await customer.waitForURL(origin + "/en/receipt/" + accepted.id);
  await shop.getByText(/Feedback discount · 15% of €10.00/).waitFor();
  assert.equal(accepted.total, 1100);
  const receipt = JSON.parse(accepted.snapshot);
  assert.equal(receipt.lines[0].cents, 850);
  assert.equal(receipt.deliveryFee, 250);
  assert.equal(receipt.paymentFee, 0);
  assert.deepEqual(receipt.reward, {
    percent: 15,
    eligible: 1000,
    cents: 150,
    source: "feedback",
    reason: "order-feedback",
  });
  assert.equal(
    await db.prepare('SELECT count(*) n FROM "order"').first("n"),
    3,
  );
  assert.equal(await db.prepare("SELECT count(*) n FROM outbox").first("n"), 2);
  assert.equal(
    await db
      .prepare("SELECT redeemedBy FROM feedback WHERE orderId='first'")
      .first("redeemedBy"),
    null,
  );
  assert.equal(
    await db
      .prepare("SELECT redeemedBy FROM feedback WHERE orderId='second'")
      .first("redeemedBy"),
    accepted.id,
  );
  await shot(customer, "receipt");
  await customer.goto("/sk/potvrdenie/" + accepted.id);
  await shot(customer, "receipt-sk", 390);
  await customer.goto("/en/receipt/second");
  await shop.getByText(/Your 15% discount has been used/).waitFor();
  await shot(customer, "used", 390);
  await admin.goto("/en/orders/" + accepted.id);
  await staff.getByText(/Feedback discount · 15%/).waitFor();
  await shot(admin, "staff");
  assert.deepEqual(errors, []);
});

test("private feedback and old settings never unlock a discount or expose experimental controls", async (t) => {
  const { db, origin, admin, customer } = await purchase(t);
  await admin.goto("/en/orders");
  assert.equal(await admin.locator('main a[href="/en/rewards"]').count(), 0);
  assert.equal((await admin.request.get("/en/rewards")).status(), 404);
  assert.match(
    await attempt(origin, admin, 0, {
      mode: "fixed",
      rates: "10",
      minimum: "0",
    }),
    /forbidden/,
  );
  assert.equal(
    await db.prepare("SELECT count(*) n FROM feedbackPolicy").first("n"),
    0,
  );
  await db
    .prepare(
      "INSERT INTO feedbackPolicy(id,revision,rates,minimum) VALUES (1,1,'[10]',0)",
    )
    .run();
  const item = {
    id: "ordinary",
    productId: "sample",
    files: {
      pieces: 1,
      items: [
        {
          id: "file",
          s3Key: "test/ordinary",
          pieces: 5,
          size: 4,
          name: "Tree.jpg",
          hasThumbnail: false,
        },
      ],
    },
  };
  await db
    .prepare("UPDATE user SET cart=? WHERE id='customer'")
    .bind(
      JSON.stringify({
        id: crypto.randomUUID(),
        saved: new Date().toISOString(),
        items: [item],
      }),
    )
    .run();
  await db
    .prepare(
      `INSERT INTO "order" (id,reference,email,status,userId,total,snapshot,paid)
    VALUES ('normal','1345678901','customer@example.invalid','delivered','customer',1250,?,1)`,
    )
    .bind(
      JSON.stringify({
        lines: [],
        locale: "en",
        deliveryFee: 250,
        paymentFee: 0,
        destination: "Test",
        checkout: { payment: "transfer", delivery: "zbox" },
      }),
    )
    .run();
  await customer.goto("/en/receipt/normal");
  await customer.locator("textarea[name=response]").fill("Feedback");
  await customer.getByRole("button", { name: "Share feedback" }).click();
  await customer.getByText("Thank you for your feedback.").waitFor();
  assert.equal(
    await db
      .prepare("SELECT percent FROM feedback WHERE orderId='normal'")
      .first("percent"),
    null,
  );
  await db
    .prepare("UPDATE feedback SET percent=10 WHERE orderId='normal'")
    .run();
  await customer.goto("/en/order?bag=1");
  await customer
    .locator("main")
    .getByText(/12\.50/)
    .first()
    .waitFor();
  const text = await customer.locator("main").innerText();
  assert.doesNotMatch(text, /Feedback discount/);
  assert.match(text, /12\.50/);
});

test("optional permission earns one reward, only staff can publish and the customer can withdraw", async (t) => {
  const { db, mf, customer, admin, shot, errors, origin } = await purchase(
    t,
    process.env.FEEDBACK_SHOTS,
  );
  const item = {
    id: "prints",
    productId: "sample",
    size: { dimensions: [100, 150] },
    configuration: [],
    files: {
      pieces: 1,
      items: [
        {
          id: "file",
          name: "Lake.jpg",
          s3Key: "test/lake",
          pieces: 5,
          size: 4,
          hasThumbnail: false,
        },
      ],
    },
  };
  const snapshot = {
    total: 1250,
    deliveryFee: 250,
    paymentFee: 0,
    destination: "Z-BOX 01",
    locale: "en",
    checkout: {
      payment: "transfer",
      delivery: "zbox",
      phone: "+421 900 000 000",
    },
    lines: [
      {
        item,
        name: { en: "Photo prints", sk: "Fotografie" },
        options: { en: [], sk: [] },
        quantity: 5,
        perPhoto: true,
        cents: 1000,
      },
    ],
  };
  const add = async (id, reference, locale) =>
    db
      .prepare(
        `
    INSERT INTO "order" (id,reference,email,status,userId,total,snapshot,paid)
    VALUES (?,?,'customer@example.invalid','delivered','customer',1250,?,1)`,
      )
      .bind(id, reference, JSON.stringify({ ...snapshot, locale }))
      .run();
  const main = customer.locator("main");
  const staff = admin.locator("main");
  const contact = await customer.context().newPage();
  const token = "test-private@example.invalid";
  const publication = main.locator("input[name=publish]");
  const response = main.locator("textarea[name=response]");
  await add("private", "2600000580", "en");
  await customer.goto("/en/receipt/private");
  assert.equal(await publication.isChecked(), false);
  await response.fill("Please let the colours dry a little longer.");
  await main.getByRole("button", { name: "Share feedback" }).click();
  await main.getByText("Your feedback stays private.").waitFor();
  assert.doesNotMatch(await main.innerText(), /5%|Withdraw/);
  await shot(customer, "private", 390);
  for (const lang of ["sk", "en"]) {
    const sk = lang === "sk";
    const text = sk
      ? "Na matnom papieri krásne vynikli farby z nášho výletu."
      : "The colours came out a little darker than I expected.";
    const id = lang + "-quote";
    const url = (sk ? "/sk/potvrdenie/" : "/en/receipt/") + id;
    const queue = sk ? "/sk/objednavky/hodnotenia" : "/en/orders/feedback";
    const path = sk ? "/sk/kontakt" : "/en/contact";
    await add(id, sk ? "2600000581" : "2600000582", lang);
    await customer.goto(url);
    assert.equal(await publication.isChecked(), false);
    await response.fill(text);
    await shot(customer, lang + "-permission", sk ? 390 : 1280);
    await response.fill(text + " " + token);
    await publication.check();
    await main
      .getByRole("button", {
        name: sk ? "Odoslať hodnotenie" : "Share feedback",
      })
      .click();
    await main
      .getByText(sk ? /Získali ste zľavu 5/ : /You earned 5%/)
      .waitFor();
    assert.equal(await main.locator("textarea[name=response]").count(), 0);
    await shot(customer, lang + "-earned", sk ? 390 : 1280);
    assert.equal(
      (await customer.request.get(queue, { maxRedirects: 0 })).status(),
      307,
    );
    await contact.goto(path);
    assert.equal(await contact.locator("blockquote").count(), 0);
    await admin.goto(queue);
    const input = staff.locator("textarea[name=excerpt]");
    const publish = staff.getByRole("button", {
      name: sk ? "Zverejniť úryvok" : "Publish excerpt",
    });
    assert.equal(await input.count(), 1);
    await publish.click();
    await staff.getByRole("alert").waitFor();
    await input.fill(text);
    await admin.reload();
    await input.fill(text);
    await shot(admin, lang + "-review", sk ? 390 : 1280);
    await publish.click();
    await input.waitFor({ state: "detached" });
    await admin.goto(queue + "?view=website");
    await staff.locator("blockquote").getByText(text).waitFor();
    await shot(admin, lang + "-published", sk ? 390 : 1280);
    await contact.reload();
    const publicText = contact.locator("blockquote");
    assert.ok((await publicText.innerText()).includes(text));
    assert.match(await contact.locator("figcaption").innerText(), /5\s*%/);
    const html = await (await contact.request.get(path)).text();
    assert.ok(
      !html.includes(token) &&
        !html.includes(id) &&
        !html.includes("260000058"),
    );
    await shot(contact, lang + "-contact", 1280);
    await shot(contact, lang + "-contact", 390);
    await contact.emulateMedia({ colorScheme: "dark" });
    await shot(contact, lang + "-contact-dark", 320);
    await contact.emulateMedia({ colorScheme: "light" });
    if (sk) {
      await customer.reload();
      assert.equal(await main.locator("blockquote").innerText(), text);
      await main
        .getByRole("button", { name: "Odvolať súhlas so zverejnením" })
        .click();
      await main.getByText(/Súhlas ste odvolali/).waitFor();
      await shot(customer, "sk-withdrawn", 390);
    } else {
      await staff.getByRole("button", { name: "Hide", exact: true }).click();
      await staff.locator("blockquote").waitFor({ state: "detached" });
    }
    await admin.goto(queue);
    await staff
      .getByText(sk ? /Na kontrolu nečakajú/ : /No feedback waiting/)
      .waitFor();
    await contact.reload();
    assert.equal(await publicText.count(), 0);
  }
  await contact.close();
  const bucket = await mf.getR2Bucket("PHOTOS");
  await bucket.put("original/test/lake", "jpeg");
  await db
    .prepare("UPDATE user SET cart=? WHERE id='customer'")
    .bind(
      JSON.stringify({
        id: crypto.randomUUID(),
        saved: new Date().toISOString(),
        items: [item],
      }),
    )
    .run();
  await customer.goto("/en/order?bag=1");
  await main.getByText(/Feedback discount · 5% of €10.00/).waitFor();
  await main.locator("select[name=point]").selectOption("Z001");
  await shot(customer, "en-bag", 390);
  await main.getByRole("button", { name: "Review order" }).click();
  await main.getByRole("checkbox").check();
  await shot(customer, "en-checkout", 1280);
  await main
    .getByRole("button", { name: "Order with obligation to pay" })
    .click();
  await customer.waitForURL(origin + "/en/receipt/*");
  await main.getByText(/Feedback discount · 5% of €10.00/).waitFor();
  await shot(customer, "en-receipt", 390);
  const placed = await db
    .prepare('SELECT * FROM "order" WHERE checkoutKey IS NOT NULL')
    .first();
  assert.equal(placed.total, 1200);
  assert.equal(JSON.parse(placed.snapshot).deliveryFee, 250);
  assert.equal(
    await db
      .prepare("SELECT count(*) n FROM feedback WHERE redeemedBy=?")
      .bind(placed.id)
      .first("n"),
    1,
  );
  assert.deepEqual(errors, []);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { purchase } from "./purchase.mjs";
import { assignRole } from "./role-fixture.mjs";

test("the administrator assigns one share and the photographer chooses its recipient", async (t) => {
  const shots = process.env.STUDIO_RATE_SHOTS;
  const {
    admin,
    customer: studio,
    origin,
    mf,
    db,
    errors,
  } = await purchase(t, shots);
  await assignRole(db, "customer", "photographer");
  await db
    .prepare(
      "UPDATE photographer SET name='Lipa Studio',accent='#174a43',background='#f5f8f4',typography='lora' WHERE userId='customer'",
    )
    .run();
  const id = crypto.randomUUID(),
    share = crypto.randomUUID(),
    host = new URL(origin).host;
  await db
    .prepare(
      "INSERT INTO gallery(id,title,host,photographerId,share) VALUES (?,'Svetlo Tatier',?,'customer',?)",
    )
    .bind(id, host, share)
    .run();
  const photo = readFileSync("public/family.jpg");
  const bucket = await mf.getR2Bucket("PHOTOS");
  for (let i = 0; i < 2; i++) {
    const key = crypto.randomUUID();
    await db
      .prepare(
        "INSERT INTO galleryPhoto (id,galleryId,name,size,ready) VALUES (?,?,?,?,1)",
      )
      .bind(key, id, "Family-" + i + ".jpg", photo.length)
      .run();
    for (const prefix of ["original/", "thumbnail/"])
      await bucket.put(prefix + "gallery/" + id + "/" + key, photo, {
        customMetadata: { width: "1920", height: "1282" },
      });
  }
  const { AUTH_SECRET } = await mf.getBindings();
  const invitation = createHmac("sha256", AUTH_SECRET)
    .update(id + "." + host + "." + share)
    .digest("base64url");
  const button = (page, name) =>
    page.getByRole("button", { name, exact: true });
  const capture = async (page, where, label) => {
    if (!shots) return;
    await page.evaluate(() => document.fonts.ready);
    await where.evaluate((element) =>
      element.scrollIntoView({ block: "center", behavior: "instant" }),
    );
    await page.waitForTimeout(320);
    await where.screenshot({
      path: shots + "/" + label + ".png",
      animations: "disabled",
    });
  };
  await admin.goto("/en/users/customer");
  const rate = admin.getByLabel("Share of print sales (%)");
  const save = async (n) => {
    await admin.reload();
    await rate.fill(String(n));
    await button(admin, "Save share").click();
    await admin
      .locator("form:has(input[name=owner]) [role=status]")
      .filter({ hasText: "Saved" })
      .waitFor();
    assert.equal(
      (
        await db
          .prepare(
            "SELECT percent FROM studioRate WHERE photographerId='customer'",
          )
          .first()
      )?.percent ?? 0,
      n,
    );
  };
  assert.equal(await rate.inputValue(), "0");
  await save(20);
  await capture(admin, admin.locator("form:has(input[name=owner])"), "admin");
  const settings = "/en/gallery/manage?view=studio";
  await studio.goto(settings);
  const choose = async (name) => {
    await studio.getByRole("radio", { name, exact: true }).check();
    await button(studio, "Save choice").click();
    await studio
      .locator("form:has(input[value=margin]) [role=status]")
      .filter({ hasText: "Saved" })
      .waitFor();
    await button(studio, "Save choice").waitFor();
  };
  assert.ok(
    await studio.getByRole("radio", { name: "Keep as margin" }).isChecked(),
  );
  await capture(
    studio,
    studio.locator("form:has(input[value=margin])"),
    "margin",
  );
  await choose("Give clients a discount");
  assert.equal(
    (await db.prepare("SELECT mode FROM studioRate").first()).mode,
    "client",
  );
  await studio.setViewportSize({ width: 390, height: 900 });
  await capture(
    studio,
    studio.locator("form:has(input[value=margin])"),
    "client",
  );
  await studio.goto("/en/gallery/manage/" + id);
  await studio.getByText("Add a message", { exact: true }).click();
  assert.match(
    await studio.locator("main textarea").first().inputValue(),
    /20% off prints/,
  );
  await capture(
    studio,
    studio.locator("main textarea").first().locator(".."),
    "invitation",
  );
  async function order(mode, net) {
    const context = await admin
      .context()
      .browser()
      .newContext({ baseURL: origin, viewport: { width: 1280, height: 950 } });
    await context.route("**/*", (route) =>
      new URL(route.request().url()).origin === origin
        ? route.continue()
        : route.abort(),
    );
    const page = await context.newPage();
    page.setDefaultTimeout(13500);
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto("/en/gallery#" + id + "." + invitation);
    const quick = button(page, "Order photo prints");
    await quick.waitFor();
    const client = mode === "client";
    const offers = page.locator("#prints");
    assert.equal(
      (await offers.innerText()).includes("Photographer discount"),
      client,
    );
    assert.ok((await offers.innerText()).includes(net));
    await capture(page, offers, "gallery-" + mode);
    await quick.click();
    const frame = page.frameLocator(".gallery-order iframe");
    const main = frame.locator("main");
    const branded = async () => {
      assert.equal(await frame.locator(".studio-theme").count(), 1);
      assert.equal(
        await frame
          .locator(".page-shift > header, .page-shift > footer")
          .count(),
        0,
      );
    };
    await button(frame, "Continue").waitFor();
    assert.ok((await main.innerText()).includes(net), await main.innerText());
    await branded();
    if (client) await capture(page, page.locator(".gallery-order"), "editor");
    await button(frame, "Continue").click();
    await main.locator("input[name=email]").fill("guest@example.invalid");
    assert.equal(
      (await main.innerText()).includes("Photographer discount"),
      client,
    );
    await branded();
    if (client) await capture(page, page.locator(".gallery-order"), "bag");
    await main.locator("input[name=phone]").fill("+421 900 000 000");
    await main.locator('input[value="zbox"]').check();
    await main.locator("select[name=point]").selectOption("Z001");
    const review = button(frame, "Review order");
    const place = button(frame, "Order with obligation to pay");
    await review.click();
    await main.getByRole("checkbox").check();
    await place.waitFor();
    if (client) {
      await save(15);
      await place.click();
      await review.waitFor();
      assert.match(await main.innerText(), /Photographer discount · 15%/);
      assert.equal(
        await db.prepare('SELECT count(*) n FROM "order"').first("n"),
        0,
      );
      await review.click();
      await main.getByRole("checkbox").check();
      await branded();
      await capture(page, page.locator(".gallery-order"), "review");
    }
    await place.click();
    await page.waitForFunction(() =>
      document
        .querySelector(".gallery-order iframe")
        ?.contentWindow.location.pathname.includes("/receipt/"),
    );
    const accepted = await db
      .prepare('SELECT id,total,snapshot FROM "order" WHERE total=?')
      .bind(client ? 590 : 650)
      .first();
    assert.ok(accepted, await main.innerText());
    const data = JSON.parse(accepted.snapshot);
    assert.equal(data.reward?.source, client ? "gallery" : undefined);
    assert.equal(data.lines[0].cents, client ? 340 : 400);
    const margin = await db
      .prepare("SELECT cents FROM studioMargin WHERE orderId=?")
      .bind(accepted.id)
      .first();
    assert.equal(margin?.cents, client ? undefined : 60);
    if (client)
      await main
        .getByText(/Photographer discount · 15%/)
        .first()
        .waitFor();
    else
      assert.doesNotMatch(
        await main.innerText(),
        /margin|15%|Photographer discount/i,
      );
    await branded();
    await main
      .getByText("Order summary", { exact: true })
      .first()
      .evaluate((el) =>
        el.scrollIntoView({ block: "center", behavior: "instant" }),
      );
    await capture(page, page.locator(".gallery-order"), "receipt-" + mode);
    await admin.goto("/en/orders/" + accepted.id);
    await admin
      .getByText(
        client ? /Photographer discount · 15%/ : /Photographer margin · 15/,
      )
      .first()
      .waitFor();
    if (!client)
      await capture(
        admin,
        admin
          .getByText(/Photographer margin · 15/)
          .first()
          .locator("../.."),
        "staff",
      );
    await admin.goto("/en/users/customer");
    await context.close();
    return accepted;
  }
  const saved = await order("client", "3.20");
  await studio.goto(settings);
  await choose("Keep as margin");
  const fullPrice = await order("margin", "4.00");
  await studio.goto(settings);
  const balances = studio
    .locator("section")
    .filter({ has: studio.getByRole("heading", { name: "Order margins" }) })
    .last();
  assert.match(await balances.innerText(), /Awaiting client payment.*0\.60/);
  await capture(studio, balances, "balances");
  await db
    .prepare('UPDATE "order" SET paid=1 WHERE id=?')
    .bind(fullPrice.id)
    .run();
  await studio.reload();
  assert.match(await balances.innerText(), /Paid orders.*0\.60/);
  await db
    .prepare('UPDATE "order" SET cancelledAt=1 WHERE id=?')
    .bind(fullPrice.id)
    .run();
  await studio.reload();
  assert.equal(await balances.count(), 0);
  await save(0);
  assert.equal(
    await db
      .prepare('SELECT snapshot FROM "order" WHERE id=?')
      .bind(saved.id)
      .first("snapshot"),
    saved.snapshot,
  );
  assert.deepEqual(errors, []);
});

import { test } from "node:test";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import { unzipSync } from "fflate";
import { cameraJpeg, checkRecord } from "../tests/photo-metadata.mjs";
import { startShop } from "./local.mjs";

async function pictures(page) {
  const files = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 720;
    canvas.height = 480;
    const c = canvas.getContext("2d");
    return [
      "#d9b279",
      "#f99673",
      "#89bfa8",
      "#6597c6",
      "#996697",
      "#cc989c",
    ].map((shade, k) => {
      const gradient = c.createLinearGradient(0, 0, 0, 480);
      gradient.addColorStop(0, shade);
      gradient.addColorStop(0.8, "#ffefd1");
      c.fillStyle = gradient;
      c.fillRect(0, 0, 720, 480);
      c.fillStyle = "#fff6d5";
      c.beginPath();
      c.arc(150 + ((k * 235) % 420), 105 + k * 15, 60, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = "#123443";
      for (let i = 0; i < 5; i++) {
        c.globalAlpha = 0.16 + i * 0.18;
        c.beginPath();
        c.moveTo(0, 480);
        for (let x = 0; x <= 720; x++) {
          c.lineTo(
            x,
            180 +
              45 * i +
              38 * Math.sin(x / 90 + k + i) +
              24 * Math.cos(x / 44 + k - i) +
              7 * Math.cos(x / 21 + i),
          );
        }
        c.lineTo(720, 480);
        c.fill();
      }
      c.globalAlpha = 1;
      return canvas.toDataURL("image/jpeg").split(",")[1];
    });
  });
  return files.map((bytes, i) => ({
    name: i < 2 ? "Tatras.jpg" : "Trail-" + i + ".jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.from(bytes, "base64"),
  }));
}

async function shot(page, name, mask = []) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(
      [...document.querySelectorAll("main img")]
        .filter((image) => image.offsetWidth)
        .map((image) => {
          image.loading = "eager";
          return image.decode();
        }),
    );
  });
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  if (process.env.GALLERY_SHOTS) {
    const fullPage = !name.startsWith("viewer-") && name !== "confirm-remove";
    if (fullPage) await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({
      path: process.env.GALLERY_SHOTS + "/" + name + ".png",
      fullPage,
      animations: "disabled",
      mask,
      maskColor: "#e9eaeb",
    });
  }
}

test("private gallery preparation, invitation, favourites and free delivery", async (t) => {
  const prompts = [];
  const { db, mf, origin, mail, close } = await startShop({
    checkout: true,
    interpret(input) {
      prompts.push(JSON.parse(input.input));
      return {
        kind: "direct",
        choices: [
          {
            budget: null,
            items: [
              {
                product: "sample",
                size: [100, 150],
                options: [],
                files: [
                  { from: 1, to: 2, each: 1, landscape: null, portrait: null },
                ],
              },
            ],
          },
        ],
      };
    },
  });
  t.after(close);
  const photos = await mf.getR2Bucket("PHOTOS");
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  t.after(() => browser.close());
  async function visit(id, width = 1280) {
    const context = await browser.newContext({
      baseURL: origin,
      viewport: { width, height: 900 },
    });
    await context.route("**/*", (route) => {
      const url = new URL(route.request().url());
      return url.origin === origin ||
        (url.hostname.endsWith(".localhost") &&
          url.port === new URL(origin).port)
        ? route.continue()
        : route.abort();
    });
    if (id) {
      const token = crypto.randomUUID();
      await db
        .prepare(
          "INSERT INTO user(id,email,emailVerified,name,roles) VALUES(?,?,?,?,?)",
        )
        .bind(
          id,
          id + "@example.invalid",
          Date.now(),
          id,
          JSON.stringify(id === "admin" ? ["customer", "admin"] : ["customer"]),
        )
        .run();
      await db
        .prepare(
          "INSERT INTO session(sessionToken,userId,expires) VALUES (?,?,?)",
        )
        .bind(token, id, Date.now() + 600000)
        .run();
      await context.addCookies([
        { name: "authjs.session-token", value: token, url: origin },
      ]);
    }
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    return page;
  }
  const admin = await visit("admin");
  const owner = await visit("Maya");
  const other = await visit("Lukas");
  const guest = await visit(null, 390);
  const second = await visit(null);
  const outsider = await visit("Alex");
  const button = (page, name) =>
    page.getByRole("button", { name, exact: true });
  const access = (id) =>
    admin.getByRole("row").filter({ hasText: id + "@example.invalid" });
  await db
    .prepare("UPDATE product SET files=?")
    .bind(JSON.stringify({ piecePerFile: true, min: 2, max: 4 }))
    .run();
  await admin.goto("/sk");
  await admin.getByRole("button", { name: /Účet/ }).click();
  await admin.getByRole("menuitem", { name: "Používatelia" }).click();
  await admin.waitForURL("/sk/pouzivatelia");
  await admin.goto("/en/users");
  async function setRole(id, grant) {
    await access(id).getByRole("link", { name: "Edit" }).click();
    const box = admin.getByRole("checkbox", {
      name: "Photographer",
      exact: true,
    });
    await box.setChecked(grant);
    if (!grant) admin.once("dialog", (dialog) => dialog.accept());
    await button(admin.locator("main form").first(), "Save").click();
    await button(admin, "Saved").waitFor();
    await admin.goto("/en/users");
    assert.equal(
      await access(id).getByText("Photographer", { exact: true }).count(),
      Number(grant),
    );
  }
  for (const id of ["Maya", "Lukas"]) await setRole(id, true);
  await shot(admin, "approval");
  await owner.goto("/en/auth");
  await owner.getByRole("link", { name: /My galleries/ }).click();
  await owner.locator("main input[name=title]").fill("High Tatras");
  assert.ok(await owner.getByRole("radio", { name: "90 days" }).isChecked());
  await shot(owner, "create");
  await owner.getByText("Custom", { exact: true }).click();
  const custom = owner.getByRole("spinbutton");
  await custom.fill("366");
  assert.equal(await custom.evaluate((el) => el.checkValidity()), false);
  await owner.getByText("90 days", { exact: true }).click();
  await button(owner, "Create gallery").click();
  await owner.waitForURL(/\/en\/gallery\/manage\/[^/]+$/);
  const path = new URL(owner.url()).pathname;
  const id = path.split("/").pop();
  const fileInput = owner.locator("main input[type=file]");
  const files = await pictures(owner);
  files[2].buffer = await cameraJpeg(files[2].buffer);
  const actions = JSON.parse(
    readFileSync(".next/server/server-reference-manifest.json", "utf8"),
  );
  async function reserve(page, id, files) {
    const [action] = Object.entries(actions.node).find(
      ([, v]) => v.exportedName === "reservePhotos",
    );
    const result = await page.request.post(path, {
      headers: {
        "next-action": action,
        "content-type": "text/plain;charset=UTF-8",
        accept: "text/x-component",
        origin,
      },
      data: JSON.stringify([
        id,
        files.map((file) => ({ name: file.name, size: file.buffer.length })),
      ]),
    });
    assert.equal(result.status(), 200);
    const body = await result.text();
    return body.match(/^\w+:(\["[\da-f-]{36}"(?:,"[\da-f-]{36}")*\])$/m)?.[1];
  }
  for (const page of [other, guest, outsider]) {
    const html = await (await page.request.get(path)).text();
    assert.ok(!html.includes("High Tatras"));
    assert.equal(await reserve(page, id, [files[0]]), undefined);
  }
  await shot(owner, "empty");
  let offline = true;
  await owner.route("**/api/gallery/*", (route) => {
    if (offline && route.request().method() === "PUT") {
      offline = false;
      return route.abort();
    }
    return route.fallback();
  });
  await fileInput.setInputFiles(files);
  await button(owner, "Retry").waitFor();
  await owner.getByText("Private · 5 / 500").waitFor();
  await shot(owner, "retry");
  await button(owner, "Retry").click();
  await owner.getByText("Private · 6 / 500").waitFor();
  offline = true;
  await fileInput.setInputFiles([files[0]]);
  await button(owner, "Retry").waitFor();
  await button(owner, "Cancel").click();
  await fileInput.waitFor({ state: "attached" });
  await button(owner, "Create private link").waitFor();
  await button(owner, "Remove").first().click();
  const confirm = owner.getByRole("alertdialog");
  await shot(owner, "confirm-remove");
  await button(confirm, "Cancel").click();
  assert.equal(await owner.locator("main li img").count(), 6);
  await button(owner, "Remove").first().click();
  await button(confirm, "Remove").click();
  await owner.getByText("Private · 5 / 500").waitFor();
  await button(owner, "Set cover").first().click();
  await owner
    .locator("main li")
    .nth(1)
    .getByText("Cover", { exact: true })
    .waitFor();
  await shot(owner, "prepare");
  const source = await owner.locator("main li img").first().getAttribute("src");
  assert.equal((await guest.request.get(source)).status(), 404);
  assert.equal((await other.request.get(source)).status(), 404);
  const objects = await photos.list();
  assert.equal(objects.objects.length, 12);
  const ready = async (id) =>
    (
      await db
        .prepare(
          "SELECT id,name,size FROM galleryPhoto WHERE galleryId=? AND ready=1 ORDER BY created,id",
        )
        .bind(id)
        .all()
    ).results;
  const rows = await ready(id);
  assert.deepEqual(
    rows.map((file) => file.name),
    files.slice(1).map((file) => file.name),
  );
  const share = async () => {
    await button(owner, "Create private link").click();
    const field = owner.locator("main input[readonly]");
    await field.waitFor();
    return field.inputValue();
  };
  const link = await share();
  const deadline = () =>
    db
      .prepare("SELECT expiresAt FROM gallery WHERE id=?")
      .bind(id)
      .first("expiresAt");
  const firstExpiry = await deadline();
  assert.ok(Math.abs(firstExpiry - Date.now() - 90 * 86400000) < 60000);
  await guest.goto(link);
  const favourites = guest.locator("main li button[aria-pressed]");
  await favourites.nth(1).click();
  const download = guest.locator("main a[download]").first();
  const openDownload = await download.getAttribute("href");
  await button(owner, "Extend").click();
  await owner
    .locator(
      'time[datetime="' +
        new Date(firstExpiry + 30 * 86400000).toISOString() +
        '"]',
    )
    .waitFor();
  assert.equal(await deadline(), firstExpiry + 30 * 86400000);
  assert.deepEqual(
    await (await guest.request.get(openDownload)).body(),
    files[2].buffer,
  );
  await guest.reload();
  await guest.getByText("Favourites · 1", { exact: true }).waitFor();
  await button(guest, "Clear").click();
  assert.ok(link.startsWith(origin + "/en/gallery#"));
  await owner.getByText("Add a message").click();
  await owner
    .locator("main textarea")
    .fill("Your mountain photographs are ready.");
  await owner
    .context()
    .grantPermissions(["clipboard-read", "clipboard-write"], { origin });
  await button(owner, "Copy message with link").click();
  await owner.getByText("Copied", { exact: true }).waitFor();
  assert.equal(
    await owner.evaluate(() => navigator.clipboard.readText()),
    [
      "Your mountain photographs are ready.",
      await owner.locator("main time").innerText(),
      link,
    ].join("\n"),
  );
  await shot(owner, "share", [owner.locator("main input[readonly]")]);
  const open = async (page, invitation) => {
    await page.goto(invitation);
    await page
      .getByRole("heading", { name: "High Tatras", exact: true })
      .waitFor();
    assert.ok(!page.url().includes("#"));
  };
  await open(outsider, link);
  assert.equal(
    await outsider.locator("nav, aside, img[src*='/brand/']").count(),
    0,
  );
  assert.match(
    await outsider.locator("footer").innerText(),
    /Powered by Pixea/,
  );
  assert.doesNotMatch(await outsider.locator("header").innerText(), /Pixea/i);
  const downloaded = () =>
    db
      .prepare(
        "SELECT downloaded FROM galleryRecipient WHERE userId='Alex' AND galleryId=?",
      )
      .bind(id)
      .first();
  assert.equal((await downloaded()).downloaded, null);
  const tracked = await outsider
    .locator("main li a[download]")
    .first()
    .getAttribute("href");
  const response = await outsider.request.get(tracked);
  assert.equal(response.status(), 200);
  assert.ok((await response.body()).length);
  assert.ok((await downloaded()).downloaded);
  await outsider.getByRole("link", { name: "Slovenčina" }).click();
  await outsider.getByText(/Platí do/).waitFor();
  assert.ok((await downloaded()).downloaded);
  await open(guest, link);
  await open(second, link);
  const original = guest.locator("main li a[download]").first();
  const direct = await original.getAttribute("href");
  const originalResponse = await guest.request.get(direct);
  assert.equal(originalResponse.status(), 200);
  assert.equal(
    originalResponse.headers()["cache-control"],
    "private, no-store",
  );
  assert.deepEqual(await originalResponse.body(), files[1].buffer);
  const all = await download.getAttribute("href");
  const archive = async (page, href, expected) => {
    const raw = await page.evaluate(async (url) => {
      const response = await fetch(url);
      if (!response.ok) throw new Error("Missing archive");
      return Array.from(new Uint8Array(await response.arrayBuffer()));
    }, href);
    const entries = unzipSync(Uint8Array.from(raw));
    assert.equal(Object.keys(entries).length, expected.length);
    for (const [index, name] of Object.keys(entries).entries()) {
      assert.ok(name.endsWith(expected[index].name));
      assert.deepEqual(Buffer.from(entries[name]), expected[index].buffer);
    }
  };
  await archive(guest, all, files.slice(1));
  await shot(second, "delivery-1280");
  const opener = second.locator("main li button[aria-haspopup]").first();
  await opener.click();
  const viewer = second.getByRole("dialog");
  await viewer.getByText("1 / 5").waitFor();
  await second.keyboard.press("ArrowRight");
  await viewer.getByText("2 / 5").waitFor();
  assert.equal(await viewer.locator("img").getAttribute("alt"), files[2].name);
  await button(viewer, "Previous photo").click();
  await second.keyboard.press("ArrowLeft");
  await viewer.getByText("5 / 5").waitFor();
  await shot(second, "viewer-1280");
  await second.keyboard.press("Escape");
  assert.ok(await opener.evaluate((el) => el === document.activeElement));
  await second.getByRole("link", { name: "Explore prints" }).click();
  await second.getByRole("link", { name: "Select 2–4 photos" }).click();
  const picks = second.locator("main li button[aria-pressed]");
  await picks.first().click();
  await second.getByText("Select 2–4 photos").waitFor();
  await button(second, "Only favourites").click();
  assert.equal(await picks.count(), 1);
  await second.getByRole("link", { name: "Select 2–4 photos" }).click();
  assert.equal(await picks.count(), 5);
  await shot(second, "minimum-1280");
  await picks.nth(1).click();
  await button(second, "Print favourites").waitFor();
  await picks.nth(2).click();
  await picks.nth(3).click();
  await button(second, "Print favourites").waitFor();
  await db.prepare("UPDATE product SET files=json_set(files,'$.max',3)").run();
  await button(second, "Print favourites").click();
  await second.getByRole("alert").waitFor();
  assert.ok(
    !(await second.context().cookies()).some(
      (cookie) => cookie.name === "cartId",
    ),
  );
  await db.prepare("UPDATE product SET files=json_set(files,'$.max',4)").run();
  await second.reload();
  await second.locator('#delivery a[href="#prints"]').click();
  await db.prepare("UPDATE product SET status='draft'").run();
  await button(second, "Print favourites").click();
  await second.getByRole("alert").waitFor();
  await second.reload();
  await second.getByText("Favourites · 4", { exact: true }).waitFor();
  assert.equal(
    await second.getByText(/Order prints|Print favourites/).count(),
    0,
  );
  await archive(second, all, files.slice(1));
  await db.prepare("UPDATE product SET status='active'").run();
  await button(second, "Clear").click();
  await second.getByText("Favourites · 0", { exact: true }).waitFor();
  assert.equal((await second.request.get(all + "&only=9")).status(), 404);
  assert.equal((await second.request.get(all + "&only=1,1")).status(), 404);
  const lost = "original/gallery/" + id + "/" + rows[0].id;
  await photos.delete(lost);
  assert.equal((await second.request.get(all)).status(), 409);
  const missing = await second.request.get(
    direct.replace("locale=en", "locale=sk"),
  );
  assert.equal(missing.status(), 409);
  assert.match(await missing.text(), /Kontaktujte fotografa/);
  await photos.put(lost, files[1].buffer);
  await shot(guest, "delivery-390");
  await favourites.nth(1).click();
  assert.deepEqual(
    await (await guest.request.get(await download.getAttribute("href"))).body(),
    files[2].buffer,
  );
  await favourites.nth(3).click();
  await button(guest, "Only favourites").click();
  assert.equal(await favourites.count(), 2);
  await guest.locator("main li button[aria-haspopup]").first().click();
  const opened = guest.getByRole("dialog");
  await button(opened, "Next photo").click();
  await opened.getByText("2 / 2").waitFor();
  await shot(guest, "viewer-390");
  await opened.locator("button[aria-pressed]").click();
  await opened.locator("img").waitFor();
  assert.equal(await opened.locator("img").getAttribute("alt"), files[2].name);
  await button(opened, "Close").click();
  await button(guest, "Show all").click();
  await favourites.nth(3).click();
  await archive(guest, await download.getAttribute("href"), [
    files[2],
    files[4],
  ]);
  await guest.getByRole("link", { name: "Slovenčina" }).click();
  await guest.getByText("Obľúbené · 2", { exact: true }).waitFor();
  await shot(guest, "favourites-390");
  await guest.getByRole("link", { name: "Späť hore" }).click();
  await guest.locator('#delivery a[href="#prints"]').click();
  await favourites.nth(3).click();
  await guest.getByText("Vyberte 2 až 4 fotografie").waitFor();
  await favourites.nth(3).click();
  await shot(guest, "print-390");
  const unrelated = {
    id: crypto.randomUUID(),
    productId: "sample",
    files: { pieces: 1, items: [] },
  };
  const guestCookie = crypto.randomUUID();
  await db
    .prepare('INSERT INTO "guest-cart" (id,content) VALUES (?,?)')
    .bind(
      guestCookie,
      JSON.stringify({
        id: crypto.randomUUID(),
        locale: "sk",
        saved: new Date().toISOString(),
        items: [unrelated],
      }),
    )
    .run();
  await guest
    .context()
    .addCookies([{ url: origin, name: "cartId", value: guestCookie }]);
  await button(guest, "Vytlačiť výber").click();
  await guest.locator('iframe[src*="/sk/objednavka/polozka/"]').waitFor();
  const order = guest.frameLocator("iframe");
  const description = order.getByRole("textbox", { name: "Vaša predstava" });
  await description.waitFor();
  assert.deepEqual(
    await order
      .locator("section:has(#print-request) > div > div > ul > li img")
      .evaluateAll((images) => images.map((image) => image.alt)),
    [files[2].name, files[4].name],
  );
  assert.equal(await order.locator("main #settings").count(), 0);
  assert.equal(prompts.length, 0);
  assert.equal(
    await guest.locator("#delivery a[download]").first().innerText(),
    "Stiahnuť výber",
  );
  assert.doesNotMatch(
    await guest.locator("#delivery").innerText(),
    /CEST|CET|GMT|UTC|SELČ|SEČ/,
  );
  assert.ok(guest.url().includes("/sk/galeria/"));
  const cartId = (await guest.context().cookies()).find(
    (c) => c.name === "cartId",
  ).value;
  const cart = JSON.parse(
    await db
      .prepare('SELECT content FROM "guest-cart" WHERE id=?')
      .bind(cartId)
      .first("content"),
  );
  assert.equal(cartId, guestCookie);
  assert.equal(cart.items.length, 2);
  assert.equal(cart.items[1].needsConfirmation, true);
  assert.deepEqual(cart.items[0], unrelated);
  assert.deepEqual(
    cart.items[1].files.items.map((file) => file.id),
    [rows[1].id, rows[3].id],
  );
  assert.equal((await photos.list()).objects.length, 12);
  const imported = cart.items[1].files.items[0];
  const grant = await db
    .prepare("SELECT share,host,photographerId FROM gallery WHERE id=?")
    .bind(id)
    .first();
  const studioGrant = createHash("sha256")
    .update(JSON.stringify([id, grant.share, grant.host, grant.photographerId]))
    .digest("hex");
  await checkRecord(imported, files[2].buffer, {
    studioGrant,
    gallery: "High Tatras",
    studio: null,
  });
  const html = await (await guest.request.get(guest.url())).text();
  assert.doesNotMatch(html, /Fixture Camera|Private Author|ExposureTime/);
  assert.ok(!html.includes(imported.metadata.checksum));
  assert.ok(!html.includes(studioGrant));
  const words = "Z každej jednu fotku 10 × 15 cm.";
  await description.fill(words);
  await button(order, "Pripraviť objednávku").click();
  await order.locator(".review-item").first().waitFor();
  assert.equal(prompts.length, 1);
  assert.equal(prompts[0].count, 2);
  assert.equal(prompts[0].request, words);
  const updated = JSON.parse(
    await db
      .prepare('SELECT content FROM "guest-cart" WHERE id=?')
      .bind(cartId)
      .first("content"),
  );
  assert.deepEqual(
    updated.request.files.map((file) => file.id),
    [rows[1].id, rows[3].id],
  );
  assert.deepEqual(updated.items[0], unrelated);
  const sourceKey = imported.s3Key;
  const preserved = "/api/s3/download?key=" + encodeURIComponent(sourceKey);
  assert.equal((await guest.request.get(preserved)).status(), 200);
  assert.equal((await second.request.get(preserved)).status(), 404);
  await db.prepare("UPDATE gallery SET expiresAt=1 WHERE id=?").bind(id).run();
  await owner.goto("/en/gallery/manage");
  await owner.getByText("Expired", { exact: true }).waitFor();
  assert.equal(
    await owner.getByRole("link", { name: /High Tatras/ }).count(),
    0,
  );
  assert.equal((await guest.request.get(direct)).status(), 404);
  assert.equal((await guest.request.get(all)).status(), 404);
  assert.equal((await guest.request.get(preserved)).status(), 200);
  await db
    .prepare("UPDATE gallery SET expiresAt=? WHERE id=?")
    .bind(firstExpiry, id)
    .run();
  await owner.goto(path);
  await button(owner, "Stop sharing").click();
  await button(confirm, "Stop sharing").click();
  await button(owner, "Create private link").waitFor();
  for (const url of [direct, all]) {
    assert.equal((await guest.request.get(url)).status(), 404);
    assert.equal((await second.request.get(url)).status(), 404);
  }
  assert.equal((await guest.request.get(preserved)).status(), 200);
  const newLink = await share();
  assert.ok(newLink !== link);
  await open(outsider, newLink);
  assert.equal((await downloaded()).downloaded, null);
  await outsider.getByText(/Favourites · 0/).waitFor();
  const newArchive = await outsider
    .locator("main a[download]")
    .first()
    .getAttribute("href");
  await archive(outsider, newArchive, files.slice(1));
  assert.ok((await downloaded()).downloaded);
  await second.goto(link);
  await second.getByText(/link is unavailable/).waitFor();
  await open(second, newLink);
  await setRole("Maya", false);
  assert.equal(
    (
      await second.request.get(
        await second.locator("main a[download]").first().getAttribute("href"),
      )
    ).status(),
    404,
  );
  assert.equal(await reserve(owner, id, [files[0]]), undefined);
  assert.ok(
    !(await (await owner.request.get(path)).text()).includes("High Tatras"),
  );
  const edge = crypto.randomUUID();
  await db
    .prepare(
      "INSERT INTO gallery (id,photographerId,title) VALUES (?,'Lukas','Full album')",
    )
    .bind(edge)
    .run();
  await db
    .prepare(
      "WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM seq WHERE n<499) INSERT INTO galleryPhoto (id,galleryId,name,size,ready) SELECT 'edge-'||n,?,'sample.jpg',100,1 FROM seq",
    )
    .bind(edge)
    .run();
  assert.equal(await reserve(other, edge, files.slice(0, 2)), undefined);
  const winners = (
    await Promise.all([
      reserve(other, edge, [files[0]]),
      reserve(other, edge, [files[0]]),
    ])
  ).filter(Boolean);
  assert.equal(winners.length, 1);
  const [last] = JSON.parse(winners[0]);
  const finalPut = () =>
    other.request.put("/api/gallery/" + edge + "?photo=" + last, {
      headers: { origin, "content-type": "image/jpeg" },
      data: files[0].buffer,
    });
  assert.equal((await finalPut()).status(), 204);
  assert.equal((await finalPut()).status(), 204);
  assert.equal((await ready(edge)).length, 500);
  assert.equal(await reserve(other, edge, [files[0]]), undefined);

  const lookup = "/api/gallery/inventory";
  assert.equal((await outsider.request.get(lookup)).status(), 404);
  const inventory = await (await admin.request.get(lookup)).json();
  assert.equal(
    inventory.objects.filter((row) => row.state === "gallery").length,
    12,
  );
  assert.equal(
    inventory.objects.filter((row) => row.state === "recent").length,
    2,
  );
  assert.equal((await photos.list()).objects.length, 14);
  await db
    .prepare("DELETE FROM galleryPhoto WHERE galleryId=? AND id=?")
    .bind(id, rows[1].id)
    .run();
  const saved = "gallery/" + id + "/" + crypto.randomUUID();
  const held = "gallery/" + id + "/" + crypto.randomUUID();
  await db
    .prepare("INSERT INTO retentionLog VALUES(?,?,'grace','cart')")
    .bind("grace:" + held, Date.now())
    .run();
  const ordered = "gallery/" + id + "/" + crypto.randomUUID();
  const pending = crypto.randomUUID();
  const stored = (s3Key) =>
    JSON.stringify({ items: [{ files: { items: [{ s3Key }] } }] });
  await db
    .prepare("UPDATE user SET cart=? WHERE id='Alex'")
    .bind(stored(saved))
    .run();
  await db
    .prepare('INSERT INTO "order" (id,email,snapshot) VALUES (?,?,?)')
    .bind(crypto.randomUUID(), "client@example.invalid", stored(ordered))
    .run();
  await db
    .prepare(
      "INSERT INTO galleryPhoto (id,galleryId,name,size) VALUES (?,?,'partial.jpg',4)",
    )
    .bind(pending, id)
    .run();
  for (const key of [
    saved,
    held,
    ordered,
    "gallery/" + id + "/" + pending,
    "unknown",
  ]) {
    await photos.put("original/" + key, new Uint8Array(4));
  }
  const audit = await (await admin.request.get(lookup)).json();
  for (const [state, count] of [
    ["cart", 3],
    ["order", 1],
    ["pending", 1],
    ["grace", 1],
    ["uncertain", 1],
  ]) {
    assert.equal(
      audit.objects.filter((row) => row.state === state).length,
      count,
    );
  }
  assert.equal((await photos.list()).objects.length, 19);
  await other.goto("/en/gallery/manage");
  await other.getByText("Studio settings").click();
  const form = other.locator("main form#studio");
  await form.locator("input[name=name]").fill("Blue Hill");
  await form.locator("input[name=slug]").fill("admin");
  await button(form, "Save").click();
  await other
    .getByText("Choose a different studio address.", { exact: true })
    .waitFor();
  assert.equal(
    await form.locator("input[name=name]").inputValue(),
    "Blue Hill",
  );
  assert.equal(await form.locator("input[name=slug]").inputValue(), "admin");
  await form.locator("input[name=slug]").fill("blue-hill");
  await form.locator("input[name=logo]").setInputFiles(files[0]);
  // This Worker has no OpenAI key. A failed suggestion keeps the manual draft usable.
  await button(form, "Suggest 3 styles with AI").click();
  await form.getByText(/AI styles are unavailable/).waitFor();
  assert.equal(
    await form.locator("input[name=name]").inputValue(),
    "Blue Hill",
  );
  await button(form, "Save").click();
  await other.getByText("Saved", { exact: true }).waitFor();
  const home = form.getByRole("link", { name: /blue-hill\.localhost/ });
  const studio = await home.getAttribute("href");
  assert.equal(
    new URL(studio, origin).href,
    origin.replace("localhost", "blue-hill.localhost") + "/en",
  );
  await form.locator("input[name=name]").fill("Blue Hill Studio");
  const savedBrand = other.waitForResponse(
    (response) =>
      response.request().method() === "POST" && response.url() === other.url(),
  );
  await button(form, "Save").click();
  assert.ok((await savedBrand).ok());
  await other.reload();
  assert.equal(
    await form.locator("input[name=name]").inputValue(),
    "Blue Hill Studio",
  );
  assert.equal(await home.getAttribute("href"), studio);
  await shot(other, "studio");
  await other.getByRole("link", { name: "Galleries", exact: true }).click();
  await other.locator("main input[name=title]").fill("Mountain road");
  await other.getByText("60 days", { exact: true }).click();
  await button(other, "Create gallery").click();
  await other.waitForURL(/\/en\/gallery\/manage\/[^/]+$/);
  assert.equal(
    await db
      .prepare("SELECT retentionDays FROM gallery WHERE id=?")
      .bind(other.url().split("/").pop())
      .first("retentionDays"),
    60,
  );
  await other
    .locator("main input[type=file][multiple]")
    .setInputFiles(files.slice(0, 2));
  await other.getByText("Private · 2 / 500").waitFor();
  await button(other, "Create private link").click();
  const privateUrl = await other.locator("main input[readonly]").inputValue();
  assert.ok(
    privateUrl.startsWith(origin.replace("localhost", "blue-hill.localhost")),
  );
  await second.goto(privateUrl.replace("blue-hill.localhost", "localhost"));
  await second.getByText(/link is unavailable/).waitFor();
  await second.goto(privateUrl);
  await second.getByText("Mountain road", { exact: true }).waitFor();
  await second
    .locator("header")
    .getByText("Blue Hill Studio", { exact: true })
    .waitFor();
  await shot(second, "branded");
  assert.equal(await second.locator("main li img").count(), 2);
  const delivery = await second
    .locator("main a[download]")
    .first()
    .getAttribute("href");
  await archive(
    second,
    privateUrl.split("/en/")[0] + delivery,
    files.slice(0, 2),
  );
  assert.equal((await second.request.get(delivery)).status(), 404);
  assert.deepEqual(mail, []);
});

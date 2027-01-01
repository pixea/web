import { request as localRequest } from "node:http";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import { openFonts, faces, headingFont } from "../src/studios/fonts.ts";
import { options } from "./studio-fixture.mjs";
import { startShop } from "./local.mjs";

test("combined roles, studio suggestions and branded private delivery", async (t) => {
  let visits = 0;
  let badModel = false;
  let redirectNext = false;
  const modelCalls = [];
  const { db, mf, close, origin } = await startShop({
    checkout: true,
    interpret(input) {
      modelCalls.push(input);
      if (badModel) return { options: [{ title: "Malformed proposal" }] };
      if (input.instructions.includes("Write in Slovak"))
        return {
          options: options.map((option, i) => ({
            ...option,
            title: ["Ranné svetlo", "Zlatá hodina", "Jemné tóny"][i],
            reason: [
              "Zelená z loga a krémové pozadie z webu jemne zvýraznia rodinné portréty.",
              "Teplý odtieň pripomína slnko v logu.",
              "Chladný odtieň vyváži teplé farby loga.",
            ][i],
            tagline: "Rodinná fotografia · Bratislava",
          })),
        };
      return { options };
    },
    studioSite(request, Response) {
      assert.equal(request.headers.get("cookie"), null);
      if (request.url === "https://lipa.studio/theme.css")
        return new Response(
          "h1 {color:rgb(24, 49, 99); font-family: 'Playfair Display', serif}",
          {
            headers: { "Content-Type": "text/css" },
          },
        );
      assert.equal(request.url, "https://lipa.studio/");
      visits++;
      if (redirectNext)
        return new Response(null, {
          status: 302,
          headers: { Location: "https://lipa.studio/" },
        });
      return new Response(
        `<!doctype html><html><head>
        <meta property="og:site_name" content="Lipa Studio">
        <meta name="description" content="Family photography · Bratislava">
        <meta name="theme-color" content="#32604d">
        <link rel="stylesheet" href="https://other.invalid/site.css">
        <link rel="stylesheet" href="/theme.css?v=cache">
        <style>body { background:#f7f3e9; color:#bd704d; font-family:Georgia,serif }</style>
        </head><body><h1>Family portraits in Bratislava</h1><script>SECRET</script><p>SECRET</p></body></html>`,
        { headers: { "Content-Type": "text/html" } },
      );
    },
  });

  const browser = await chromium.launch({
    args: ["--host-resolver-rules=MAP * ~NOTFOUND"],
    executablePath: process.env.CHROMIUM_PATH,
  });
  t.after(async () => {
    try {
      // Let the last page finish its prefetches while local interception is active.
      await Promise.all(
        browser
          .contexts()
          .flatMap((ctx) =>
            ctx.pages().map((page) => page.waitForLoadState("networkidle")),
          ),
      );
    } finally {
      await browser.close();
      await close();
    }
  });
  // Intercept the simulated production hosts before creating any pages.
  // All browser traffic stays in this disposable local Worker.
  const base = "https://pixea.sk",
    studio = "https://lipa.pixea.sk";
  async function visit(id) {
    const context = await browser.newContext({
      baseURL: base,
      reducedMotion: "reduce",
      serviceWorkers: "block",
      viewport: { width: 1360, height: 940 },
    });
    await context.route("**/*", async (route) => {
      const req = route.request();
      if (![base, studio].includes(new URL(req.url()).origin))
        return route.abort();
      const headers = await req.allHeaders();
      delete headers["accept-encoding"];
      headers.host = headers["x-forwarded-host"] = new URL(req.url()).host;
      headers["x-forwarded-proto"] = "https";
      const url = new URL(req.url());
      const res = await new Promise((resolve, reject) => {
        const local = localRequest(
          origin + url.pathname + url.search,
          { method: req.method(), headers },
          resolve,
        );
        local.setTimeout(15000, () =>
          local.destroy(new Error("Local response timed out")),
        );
        local.on("error", reject);
        local.end(req.postDataBuffer());
      });
      const out = { ...res.headers };

      delete out["transfer-encoding"];
      delete out["content-length"];
      if (out["set-cookie"]) out["set-cookie"] = out["set-cookie"].join("\n");
      const chunks = [];
      for await (const chunk of res) chunks.push(chunk);
      // A navigation can cancel a prefetched route while the Worker is responding.
      if (req.failure()) return;
      await route.fulfill({
        status: res.statusCode,
        headers: out,
        body: Buffer.concat(chunks),
      });
    });
    if (id) {
      const session = crypto.randomUUID();
      await db
        .prepare(
          "INSERT INTO session(sessionToken,userId,expires) VALUES (?,?,?)",
        )
        .bind(session, id, Date.now() + 600000)
        .run();
      await context.addCookies([
        { name: "__Secure-authjs.session-token", value: session, url: base },
        { name: "authjs.session-token", value: session, url: base },
      ]);
    }
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    page.on("pageerror", (e) => t.diagnostic(e.message.slice(0, 200)));
    return page;
  }
  for (const [id, name, role, verified] of [
    ["buyer", "Martina Holá", "customer", 1],
    ["new", "Michal Rybár", "customer", null],
    ["owner", "Daniel Kováč", "photographer", 1],
    ["admin", "Nina Urbanová", "admin", 1],
    ["lipa", "Eva Nováková", "admin", 1],
  ])
    await db
      .prepare(
        "INSERT INTO user(id,name,email,roles,emailVerified) VALUES(?,?,?,?,?)",
      )
      .bind(
        id,
        name,
        id + "@example.invalid",
        JSON.stringify(role === "customer" ? ["customer"] : ["customer", role]),
        verified,
      )
      .run();
  await db
    .prepare("INSERT INTO photographer(userId,name) VALUES ('owner','Tatry')")
    .run();
  await db.prepare("UPDATE user SET reminderLocale='sk' WHERE id='lipa'").run();
  const admin = await visit("admin"),
    pro = await visit("lipa"),
    client = await visit();
  const btn = (p, name) => p.getByRole("button", { name, exact: true });
  async function assertHeading(
    scope,
    family,
    selector = ".studio-preview div.studio-title",
  ) {
    const actual = await scope
      .locator(selector)
      .first()
      .evaluate(async (el) => {
        const css = getComputedStyle(el);
        await document.fonts.ready;
        return css.fontFamily.split(",")[0].replaceAll('"', "");
      });
    assert.equal(actual, family);
  }
  const browse = (scope) => scope.getByRole("button", { name: /Browse fonts/ });
  const collapse = (scope) => scope.getByRole("button", { name: /Hide fonts/ });
  const selected = (scope) =>
    scope.locator("input[name=typography]").inputValue();
  async function shot(page, name, fullPage = true) {
    if (!process.env.BRAND_SHOTS) return;
    await page.evaluate(async () => {
      window.scrollTo(0, 0);
      await document.fonts.ready;
      for (const image of document.images) {
        if (image.offsetWidth) image.loading = "eager";
      }
    });
    await page.waitForFunction(() =>
      [...document.images].every(
        (image) => !image.offsetWidth || image.complete,
      ),
    );
    await page.waitForTimeout(180);
    const width = page.viewportSize().width;
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    );
    assert.ok(overflow <= 0, name + " overflows by " + overflow);
    await page.screenshot({
      path: process.env.BRAND_SHOTS + "/" + name + "-" + width + ".png",
      fullPage,
      animations: "disabled",
      mask: name === "share" ? [page.locator("main input[readonly]")] : [],
      maskColor: "#e9eaeb",
    });
  }
  async function both(page, name, full = true) {
    if (!process.env.BRAND_SHOTS) return;
    for (const width of [1360, 390]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 940 });
      await shot(page, name, full);
    }
    await page.setViewportSize({ width: 1360, height: 940 });
  }
  await admin.goto("/en/users/new");
  const box = admin.getByRole("checkbox", {
    name: "Photographer",
    exact: true,
  });
  await box.waitFor();
  assert.ok(await box.isDisabled());
  await both(admin, "unverified", false);
  await pro.goto("/en/gallery/manage");
  assert.equal(await pro.locator("input[name=title]").count(), 0);
  await admin.goto("/en/users/lipa");
  await box.check();
  await both(admin, "roles", false);
  async function saveRoles() {
    await btn(admin.locator("main form").first(), "Save").click();
    await btn(admin, "Saved").waitFor();
  }
  await saveRoles();
  assert.equal(
    await db
      .prepare("SELECT reminderLocale FROM user WHERE id='lipa'")
      .first("reminderLocale"),
    "sk",
  );
  const profile = () =>
    db.prepare("SELECT roles FROM user WHERE id='lipa'").first("roles");
  assert.deepEqual(JSON.parse(await profile()), [
    "customer",
    "photographer",
    "admin",
  ]);
  await admin.goto("/en/users");
  await both(admin, "users");
  await pro.goto("/en/auth?tab=account");
  await pro
    .locator("main h1")
    .getByText("Photographer", { exact: true })
    .waitFor();
  await both(pro, "account", false);
  if (process.env.BRAND_SHOTS) {
    // The shop header is only outside the admin.
    await pro.goto("/en");
    for (const width of [1360, 390]) {
      await pro.setViewportSize({ width, height: width === 390 ? 844 : 940 });
      await pro.locator('header button[data-signed-in="true"]:visible').click();
      await pro.getByRole("menuitem", { name: "Studio" }).waitFor();
      await shot(pro, "menu", false);
      await pro.keyboard.press("Escape");
    }
  }
  await pro.setViewportSize({ width: 1360, height: 940 });
  await pro.goto("/en/gallery/manage?view=studio");
  const form = pro.locator("#studio");
  await form.locator("[name=slug]").waitFor();
  await both(pro, "new-studio");
  await form.locator("[name=slug]").fill("lipa");
  const png = await pro.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 200;
    canvas.height = 170;
    const c = canvas.getContext("2d");
    c.fillStyle = "#bc704d";
    c.beginPath();
    c.arc(100, 30, 19, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = "#32604d";
    c.fill(
      new Path2D(
        "M96 148C31 148 18 105 13 48C72 51 98 90 96 148M104 149C106 79 135 54 187 42C180 115 165 145 104 149",
      ),
    );
    c.fillStyle = "#c69a55";
    c.fill(new Path2D("M100 110Q77 84 100 57Q123 84 100 110"));
    return canvas.toDataURL().split(",")[1];
  });
  await form.locator("[name=logo]").setInputFiles({
    name: "lipa.png",
    mimeType: "image/png",
    buffer: Buffer.from(png, "base64"),
  });
  await form.getByText("From logo").waitFor();
  await form
    .getByRole("button", { name: /Use as accent/ })
    .first()
    .click();
  await both(pro, "logo");
  // Supplying sources does not contact OpenAI until the photographer asks.
  const suggest = btn(form, "Suggest 3 styles with AI");
  const modal = pro.getByRole("dialog");
  async function openStyles() {
    await suggest.click();
    await modal.getByText("Morning light").waitFor();
  }
  async function captureIdeas(name) {
    if (!process.env.BRAND_SHOTS) return;
    for (const width of [1360, 390]) {
      await pro.setViewportSize({ width, height: width === 390 ? 844 : 940 });
      await modal.waitFor();
      await pro.waitForTimeout(200);
      const size = await modal.evaluate((el) => ({
        width: el.clientWidth,
        scroll: el.scrollWidth,
        height: el.scrollHeight,
      }));
      assert.ok(size.width >= size.scroll, name + " exceeds dialog width");
      // Extend the viewport to show the entire scrollable dialog in one image.
      await pro.setViewportSize({
        width,
        height: Math.max(width === 390 ? 844 : 940, size.height + 112),
      });
      await shot(pro, name, false);
    }
    await pro.setViewportSize({ width: 1360, height: 940 });
  }
  assert.equal(modelCalls.length, 0);
  await form.locator("[name=website]").fill("lipa.studio");
  await both(pro, "ai-start");
  await openStyles();
  assert.equal(modelCalls.length, 1);
  const request = modelCalls[0];
  assert.equal(request.store, false);
  assert.equal(request.text.format.strict, true);
  const [text, logo] = request.input[0].content;
  assert.equal(logo.type, "input_image");
  assert.equal(JSON.parse(text.text).homepage.typography, "playfair-display");
  assert.ok(JSON.parse(text.text).homepage.colours.includes("#183163"));
  assert.match(logo.image_url, /^data:image\/png;base64,iVBOR/);
  assert.equal(JSON.parse(text.text).homepage.name, "Lipa Studio");
  assert.ok(
    JSON.parse(text.text).homepage.headings.includes(
      "Family portraits in Bratislava",
    ),
  );
  assert.ok(JSON.parse(text.text).homepage.colours.includes("#32604d"));
  assert.doesNotMatch(
    text.text,
    /example.invalid|SECRET|lipa\.png|<script|https:|gallery\//i,
  );
  assert.equal(
    (
      await db
        .prepare("SELECT name FROM photographer WHERE userId='lipa'")
        .first()
    ).name,
    null,
  );
  await assertHeading(modal, "Playfair Display");
  await captureIdeas("ai-compare");
  await modal.getByText("Amber hour").click();
  await btn(modal, "Storefront").click();
  assert.equal(
    await modal.locator("input[name=accent]").inputValue(),
    "#9d4c30",
  );
  await assertHeading(modal, "Montserrat");
  await captureIdeas("ai-store");
  await modal.getByLabel("Tagline").fill("Together, as you are");
  await modal.locator("input[name=accent]").fill("#7a3b2b");
  await browse(modal).click();
  await captureIdeas("ai-fonts");
  await btn(modal, "Script").click();
  await btn(modal, "Dancing Script").click();
  await assertHeading(modal, "Dancing Script");
  await captureIdeas("ai-script");
  await collapse(modal).click();
  await modal.getByText("Soft focus").click();
  await btn(modal, "Gallery").click();
  await assertHeading(modal, "DM Sans");
  await captureIdeas("ai-minimal");
  await modal.getByText("Amber hour").click();
  assert.equal(
    await modal.getByLabel("Tagline").inputValue(),
    "Together, as you are",
  );
  assert.equal(await selected(modal), "dancing-script");
  await captureIdeas("ai-edit");
  await btn(modal, "Cancel").click();
  await modal.waitFor({ state: "hidden" });
  assert.equal(await form.locator("[name=name]").inputValue(), "");
  await btn(form, "Compare styles").click();
  assert.equal(
    await modal.locator("input[name=accent]").inputValue(),
    "#7a3b2b",
  );
  await btn(modal, "Reset style").click();
  assert.equal(
    await modal.locator("input[name=accent]").inputValue(),
    "#9d4c30",
  );
  assert.equal(await selected(modal), "montserrat");
  await modal.getByText("Morning light").click();
  await browse(modal).click();
  await btn(modal, "Lora").click();
  await assertHeading(modal, "Lora");
  await collapse(modal).click();
  await modal.getByLabel("Tagline").fill("Real moments · Bratislava");
  await btn(modal, "Apply to draft").click();
  await modal.waitFor({ state: "hidden" });
  assert.equal(await form.locator("[name=name]").inputValue(), "Lipa Studio");
  assert.equal(
    await form.locator("[name=tagline]").inputValue(),
    "Real moments · Bratislava",
  );
  assert.equal(await form.locator("[name=slug]").inputValue(), "lipa");
  assert.equal(
    (
      await db
        .prepare("SELECT name FROM photographer WHERE userId='lipa'")
        .first()
    ).name,
    null,
  );
  assert.equal(await selected(form), "lora");
  await assertHeading(form, "Lora");
  await both(pro, "ai-draft");
  badModel = true;
  await btn(form, "New ideas").click();
  await form.getByText(/AI styles are unavailable/).waitFor();
  badModel = false;
  assert.equal(
    await form.locator("[name=tagline]").inputValue(),
    "Real moments · Bratislava",
  );
  await both(pro, "ai-error");
  // Save the edited option, reload and use the persisted image without resubmitting a file.
  await btn(form, "Save").click();
  await pro.getByText("Saved", { exact: true }).waitFor();
  await pro.reload();
  await form.getByText("From logo").waitFor();
  assert.equal(
    await form.locator("[name=tagline]").inputValue(),
    "Real moments · Bratislava",
  );
  assert.equal(await selected(form), "lora");
  await assertHeading(form, "Lora");
  await browse(form).click();
  await both(pro, "studio-fonts");
  await btn(form, "Display").click();
  await btn(form, "Cinzel").click();
  await assertHeading(form, "Cinzel");
  await both(pro, "studio-display");
  await btn(form, "Original").click();
  await btn(form, "Classic").click();
  assert.equal(await selected(form), "classic");
  await collapse(form).click();
  // Check real Latin and Latin Extended assets in the built Worker.
  for (const id of openFonts) {
    const loaded = await pro.evaluate(
      async ({ name, weight }) => {
        const result = await document.fonts.load(
          weight + ' 22px "' + name + '"',
          "Šťastná rodina Ľubomíra",
        );
        return result.map((face) => face.status);
      },
      { name: faces[id].name, weight: headingFont(id).weight },
    );
    assert.deepEqual(loaded, ["loaded", "loaded"], id);
  }
  await form.locator("[name=website]").fill("");
  await openStyles();
  assert.equal(modelCalls[2].input[0].content[1].type, "input_image");
  assert.equal(
    JSON.parse(modelCalls[2].input[0].content[0].text).homepage,
    undefined,
  );
  await pro.keyboard.press("Escape");
  await modal.waitFor({ state: "hidden" });
  await form.locator("[name=website]").fill("lipa.studio");
  await btn(form, "Remove logo").click();
  await openStyles();
  assert.equal(modelCalls[3].input[0].content.length, 1);
  await pro.keyboard.press("Escape");
  await modal.waitFor({ state: "hidden" });
  await pro.reload();
  await form.getByText("From logo").waitFor();
  visits = 0;
  redirectNext = true;

  await form.locator("[name=website]").fill("http://127.0.0.1");
  assert.ok(await btn(form, "Read site details").isDisabled());
  await form.locator("[name=website]").fill("lipa.studio");
  assert.equal(visits, 0);
  await btn(form, "Read site details").click();
  await form.getByText(/No usable styles found/).waitFor();
  assert.equal(visits, 1);
  await both(pro, "fallback");
  redirectNext = false;
  await btn(form, "Read site details").click();
  await btn(form, "Apply suggestions").waitFor();
  assert.equal(visits, 2);
  await both(pro, "hints");
  assert.equal(
    await form.locator("[name=tagline]").inputValue(),
    "Real moments · Bratislava",
  );
  await btn(form, "Apply suggestions").click();
  assert.equal(await form.locator("[name=name]").inputValue(), "Lipa Studio");
  assert.equal(await form.locator("[name=accent]").inputValue(), "#32604d");
  assert.equal(await selected(form), "playfair-display");
  await both(pro, "suggestions");
  await btn(form, "Storefront").click();
  await both(pro, "store-preview");
  await btn(form, "Save").click();
  await pro.getByText("Saved", { exact: true }).waitFor();
  await pro.reload();
  await form.getByText("From logo").waitFor();
  assert.equal(
    await form.locator("[name=tagline]").inputValue(),
    "Family photography · Bratislava",
  );
  assert.equal(await selected(form), "playfair-display");
  await both(pro, "studio");
  await pro.goto("/sk/galeria/sprava?view=studio");
  await form.locator("[name=name]").waitFor();
  await both(pro, "studio-sk");
  await btn(form, "Navrhnúť 3 štýly s AI").click();
  await modal.getByText("Ranné svetlo").waitFor();
  assert.equal(modelCalls.length, 5);
  await captureIdeas("ai-sk");
  await modal.getByRole("button", { name: /Vybrať písmo/ }).click();
  await btn(modal, "Cormorant Garamond").click();
  await captureIdeas("ai-sk-fonts");
  await pro.keyboard.press("Escape");
  await modal.waitFor({ state: "hidden" });
  await pro.goto("/en/gallery/manage");
  await pro.locator("input[name=title]").fill("The Novák family");
  await both(pro, "first");
  await btn(pro, "Create gallery").click();
  await pro.waitForURL(/manage\//);
  const id = pro.url().split("/").pop();
  await both(pro, "new-gallery");
  const bucket = await mf.getR2Bucket("PHOTOS");
  async function picture(gallery, src, name) {
    const photo = crypto.randomUUID();
    const data = readFileSync("public/" + src + ".jpg");
    await db
      .prepare(
        "INSERT INTO galleryPhoto(id,galleryId,name,size,ready) VALUES(?,?,?,?,1)",
      )
      .bind(photo, gallery, name + ".jpg", data.length)
      .run();
    for (const key of ["original", "thumbnail"])
      await bucket.put(key + "/gallery/" + gallery + "/" + photo, data, {
        customMetadata: { width: "960", height: "640" },
      });
    return photo;
  }
  const cover = await picture(id, "family", "Novak-01");
  await picture(id, "design/butterfly", "Novak-02");
  await db
    .prepare("UPDATE gallery SET coverId=? WHERE id=?")
    .bind(cover, id)
    .run();
  await pro.reload();
  await btn(pro, "Create private link").waitFor();
  await both(pro, "prepare");
  await btn(pro, "Create private link").click();
  const invitation = await pro.locator("main input[readonly]").inputValue();
  assert.ok(invitation.startsWith(studio + "/en/gallery#"));
  await pro.getByText("Add a message").click();
  await both(pro, "share");
  const second = crypto.randomUUID();
  await db
    .prepare(
      "INSERT INTO gallery(id,title,photographerId) VALUES (?,'Summer in the garden','lipa')",
    )
    .bind(second)
    .run();
  await picture(second, "design/butterfly", "Nature");
  await pro.goto("/en/gallery/manage");
  assert.equal(await pro.locator("main li img").count(), 2);
  await both(pro, "galleries");
  const clientFonts = [];
  client.on("request", (request) => {
    if (request.resourceType() === "font") clientFonts.push(request.url());
  });
  await client.goto(studio + "/en");
  await client.getByText("Lipa Studio", { exact: true }).first().waitFor();
  assert.ok(!(await client.content()).includes(id));
  await assertHeading(client, "Playfair Display", ".studio-title");
  await both(client, "storefront", false);
  await client.goto(studio + "/en/order");
  await client.locator("main input[type=file]").waitFor({ state: "attached" });
  await both(client, "upload");
  await client.goto(studio + "/sk/objednavka");
  await client.locator("main input[type=file]").waitFor({ state: "attached" });
  async function checkDelivery(sk = false) {
    await client
      .locator("header")
      .getByText("Lipa Studio", { exact: true })
      .waitFor();
    assert.equal(await client.title(), "Lipa Studio");
    assert.match(
      await client.locator("link[rel=icon]").getAttribute("href"),
      /^\/api\/(gallery|studio)\//,
    );
    assert.equal(await client.locator(".radix-themes").count(), 0);
    assert.equal(
      await client
        .locator("nav, aside, header a[href='/'], img[src*='/brand/']")
        .count(),
      0,
    );
    assert.doesNotMatch(await client.locator("header").innerText(), /pixea/i);
    assert.doesNotMatch(await client.locator("main").innerText(), /pixea/i);
    assert.match(
      await client.locator("footer").innerText(),
      sk ? /tlač a doručenie.*Pixea/ : /Powered by Pixea.*prints and delivers/,
    );
    assert.equal(
      await client.locator("header a[href='https://lipa.studio']").count(),
      1,
    );
    assert.equal(await client.locator("header img").count(), 1);
    assert.equal(
      await client.locator("meta[name=referrer]").getAttribute("content"),
      "no-referrer",
    );
  }
  // A direct link must never reveal the private delivery before redemption.
  await client.goto(studio + "/en/gallery/" + id);
  await client.getByText(/link is unavailable/).waitFor();
  await checkDelivery();
  assert.equal(await client.getByText("The Novák family").count(), 0);
  await client.goto(invitation);
  await client.getByText("The Novák family", { exact: true }).waitFor();
  await assertHeading(client, "Playfair Display", "main h1");
  await checkDelivery();
  await both(client, "gallery");
  await client.locator("main li button[aria-haspopup]").first().click();
  await client.getByRole("dialog").locator("img").waitFor();
  await both(client, "lightbox", false);
  await btn(client.getByRole("dialog"), "Close").click();
  await client.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await both(client, "dark");
  await client.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await client.getByRole("button", { name: /Favourite Novak-01/ }).click();
  await client.getByText(/Print favourites/).click();
  await both(client, "select");
  await btn(client, "Open editor").click();
  await btn(client, "Continue").waitFor();
  await both(client, "editor");
  await btn(client, "Continue").click();
  await client.locator("main input[name=phone]").waitFor();
  await assertHeading(client, "Playfair Display", ".studio-title");
  await both(client, "checkout");
  await client.goto(invitation.replace("/en/gallery", "/sk/galeria"));
  await client.getByText("The Novák family", { exact: true }).waitFor();
  await checkDelivery(true);
  await both(client, "gallery-sk");
  assert.ok(clientFonts.length > 0);
  for (const url of clientFonts) {
    assert.equal(new URL(url).origin, studio);
    assert.match(url, /raleway|playfair/i);
  }
  await admin.goto("/en/users/lipa");
  await box.uncheck();
  await both(admin, "revoke", false);
  admin.once("dialog", (dialog) => dialog.accept());
  await saveRoles();
  assert.deepEqual(JSON.parse(await profile()), ["customer", "admin"]);
  assert.equal(
    await db
      .prepare("SELECT share FROM gallery WHERE id=?")
      .bind(id)
      .first("share"),
    null,
  );
  await client.goto(studio + "/en");
  assert.equal(
    await client.getByText("Lipa Studio", { exact: true }).count(),
    0,
  );
  await box.check();
  await saveRoles();
  await client.goto(invitation);
  await client.getByText(/link is unavailable/).waitFor();
  await checkDelivery();
  await both(client, "expired", false);
});

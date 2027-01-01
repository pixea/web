import { leaveFiles } from "./files.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { startShop } from "./local.mjs";

test("print entry, code resend and a keyboard return with images unavailable", async (t) => {
  const { origin, close, mail } = await startShop();
  t.after(close);
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  t.after(() => browser.close());
  for (const [locale, width, height, route] of [
    ["en", 1280, 850, "/en/order"],
    ["sk", 390, 844, "/sk/objednavka"],
  ]) {
    const page = await browser.newPage({
      baseURL: origin,
      viewport: { width, height },
      reducedMotion: "reduce",
    });
    page.setDefaultTimeout(15000);
    let fail = false;
    await page.route("**/*", async (r) => {
      const req = r.request();
      if (new URL(req.url()).origin !== origin) return r.abort();
      if (req.resourceType() === "image") {
        if (fail) return r.abort();
        await new Promise((resolve) => setTimeout(resolve, 200));
      }
      return r.continue();
    });
    const main = page.locator("main");
    async function shot(key) {
      await page.evaluate(() => document.fonts.ready);
      if (key !== "short") {
        await main.locator('.photo[data-state="ready"]').nth(1).waitFor();
        await main
          .locator("img")
          .evaluateAll((images) =>
            Promise.all(
              images
                .filter((image) => image.loading !== "lazy")
                .map((image) => image.decode()),
            ),
          );
      }
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      );
      if (process.env.DESIGN_SHOTS)
        await page.screenshot({
          path: process.env.DESIGN_SHOTS + "/" + locale + "-" + key + ".jpg",
          quality: 90,
          animations: "disabled",
        });
    }
    await page.goto("/" + locale);
    const upload = main.locator('a[href="' + route + '"]').first();
    assert.ok((await upload.boundingBox()).y < height - 50);
    await shot("home");
    await upload.focus();
    await page.keyboard.press("Enter");
    await main.locator('input[type="file"]').waitFor({ state: "attached" });
    const login =
      "/" + locale + "/auth?" + new URLSearchParams({ redirect: route });
    await page.goto(login);
    const email = main.locator('input[type="email"]');
    await email.fill(locale + "@example.invalid");
    await shot("login");
    await page.keyboard.press("Enter");
    const code = main.locator("input[name=token]");
    await code.waitFor();
    await page.waitForLoadState("networkidle");
    await shot("verify");
    if (width < 500) await page.setViewportSize({ width, height: 455 });
    await code.focus();
    await shot("short");
    assert.ok((await code.boundingBox()).y < page.viewportSize().height - 44);
    const sent = mail.length;
    await main
      .getByRole("button", { name: /Send a new code|Poslať nový kód/ })
      .click();
    await page
      .locator(".toast-viewport li")
      .filter({ hasText: /New code sent|Nový kód sme odoslali/ })
      .waitFor();
    assert.equal(mail.length, sent + 1);
    await code.fill(mail.at(-1).text.match(/[A-Z0-9]{4}-[A-Z0-9]{4}/)[0]);
    await page.keyboard.press("Enter");
    await page.waitForURL(origin + route);
    fail = true;
    await page.goto("/" + locale);
    await upload.click();
    await main.locator("input[type=file]").waitFor({ state: "attached" });
    await page.close();
  }
});

test("pulling past the top reveals the gradient and settles back", async (t) => {
  const { origin, close } = await startShop();
  t.after(close);
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  t.after(() => browser.close());
  const offset = (page) =>
    page.evaluate(
      () =>
        document.querySelector(".page-shift").getBoundingClientRect().top +
        scrollY,
    );
  const settled = (page) =>
    page.waitForFunction(
      () => document.querySelector(".page-shift").style.transform === "",
    );
  for (const [touch, reducedMotion, vendor] of [
    [false, "no-preference", "Google Inc."],
    [true, "no-preference", "Google Inc."],
    [false, "reduce", "Google Inc."],
    // Safari's own bounce does the work here.
    [false, "no-preference", "Apple Computer, Inc."],
  ]) {
    const still = reducedMotion === "reduce" || vendor.startsWith("Apple");
    const page = await browser.newPage({
      viewport: { width: touch ? 390 : 1280, height: 800 },
      hasTouch: touch,
      isMobile: touch,
      reducedMotion,
    });
    await page.addInitScript((value) => {
      Object.defineProperty(Navigator.prototype, "vendor", {
        get: () => value,
      });
    }, vendor);
    await page.goto(origin + "/en");
    await page.waitForLoadState("networkidle");
    assert.equal(
      await page.evaluate(
        () => getComputedStyle(document.documentElement).overscrollBehaviorY,
      ),
      touch || still ? "auto" : "none",
    );
    if (touch) {
      const cdp = await page.context().newCDPSession(page);
      const send = (type, y) =>
        cdp.send("Input.dispatchTouchEvent", {
          type,
          touchPoints: y ? [{ x: 200, y }] : [],
        });
      await send("touchStart", 200);
      for (let y = 220; y <= 460; y += 20) await send("touchMove", y);
      await page.waitForFunction(
        () =>
          document.querySelector(".page-shift").getBoundingClientRect().top >
          40,
      );
      await send("touchEnd");
    } else {
      await page.mouse.move(600, 400);
      await page.mouse.wheel(0, 600);
      await page.waitForFunction(() => scrollY > 300);
      assert.equal(await offset(page), 0);
      await page.mouse.wheel(0, -600);
      await page.waitForFunction(() => scrollY === 0);
      await page.mouse.wheel(0, -400);
      if (still) {
        await page.waitForTimeout(300);
        assert.equal(await offset(page), 0);
      } else
        await page.waitForFunction(
          () =>
            document.querySelector(".page-shift").getBoundingClientRect().top >
            40,
        );
    }
    if (process.env.DESIGN_SHOTS && !still)
      await page.screenshot({
        path: process.env.DESIGN_SHOTS + "/pull-" + touch + ".png",
      });
    await settled(page);
    assert.equal(await offset(page), 0);
    await page.close();
  }
});

test("slow page changes show the loading bar, then it goes back up", async (t) => {
  const { origin, close } = await startShop();
  t.after(close);
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(15000);
  await page.goto(origin + "/en");
  await page.waitForLoadState("networkidle");
  const bar = (state) =>
    page
      .locator(`.loading-bar[data-state=${state}]`)
      .waitFor({ state: "attached" });
  let release;
  const hold = async (pattern) => {
    const gate = new Promise((resolve) => (release = resolve));
    await page.route(pattern, async (route) => {
      await gate;
      await route.continue();
    });
  };
  await bar("up");
  // A link within the app.
  await hold(/\/en\/contact/);
  await page.locator('header a[href="/en/contact"]').first().click();
  await bar("down");
  await page.waitForTimeout(350);
  const box = await page.locator(".loading-bar").boundingBox();
  assert.deepEqual([box.y, box.height], [0, 4]);
  if (process.env.DESIGN_SHOTS)
    await page.screenshot({ path: process.env.DESIGN_SHOTS + "/loading.png" });
  release();
  await page.waitForURL(origin + "/en/contact");
  await bar("up");
  // The router, from the product list.
  await page.goto(origin + "/en/order/selection");
  await page.waitForLoadState("networkidle");
  await hold(/\/en\/order\/item\//);
  await page.locator("main button:has(img)").first().click();
  await bar("down");
  release();
  await page.waitForURL(/order\/item/);
  await bar("up");
  await page
    .locator("main input[type=file]")
    .setInputFiles("public/family.jpg");
  await leaveFiles(page);
  await page
    .getByRole("button", { name: "Continue", disabled: false })
    .waitFor();
  await page.waitForLoadState("networkidle");
  await hold(/bag=1/);
  // Playwright's own waiting stops while a whole page loads, so the page
  // reports the bar itself.
  const reported = page.waitForEvent("console", {
    predicate: (message) => message.text() === "loading bar down",
  });
  await page.evaluate(() => {
    const bar = document.querySelector(".loading-bar");
    new MutationObserver(() =>
      console.log("loading bar " + bar.dataset.state),
    ).observe(bar, { attributes: true });
    const review = [...document.querySelectorAll("main button")].find(
      (button) => button.textContent.trim() === "Continue",
    );
    setTimeout(() => review.click());
  });
  await reported;
  release();
  await page.waitForURL(/bag=1/);
  await bar("up");
  await page.waitForLoadState("networkidle");
  // Let the shop handle the click before suppressing the external mail app.
  await page.evaluate(() => {
    window.addEventListener("click", (event) => event.preventDefault(), {
      once: true,
    });
  });
  await page.locator('a[href^="mailto:"]').first().dispatchEvent("click");
  await page.waitForTimeout(300);
  await bar("up");
});

test("the product page shows a visitor's own photo without sending it", async (t) => {
  const { origin, close } = await startShop({ preview: true });
  t.after(close);
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  t.after(() => browser.close());
  for (const [path, own, sharp, failed] of [
    ["/en", "Your photo at its printed size", /look sharp/, /couldn’t open/],
    ["/sk", "Vaša fotka v skutočnom rozmere", /bude fotka ostrá/, /nepodarilo/],
  ]) {
    const page = await browser.newPage();
    const sent = [];
    page.on("request", (request) => {
      if (request.method() !== "GET") sent.push(request.url());
    });
    await page.goto(origin + path + "/design/product");
    await page.waitForLoadState("networkidle");
    const part = page.locator(".size-try");
    await part.locator("[role=group] button").first().click();
    const sheet = part.locator(".room-a4");
    const compare = part.getByRole("button", { name: /A4/, pressed: true });
    await compare.waitFor();
    await sheet.waitFor();
    await part.getByRole("button", { name: /A4/, pressed: true }).click();
    await sheet.waitFor({ state: "hidden" });
    await part
      .locator("input[type=file]")
      .setInputFiles("public/design/butterfly.jpg");
    await part.getByRole("img", { name: own }).waitFor();
    await part.getByText(sharp).waitFor();
    await part.locator("input[type=file]").setInputFiles({
      name: "broken.jpg",
      mimeType: "image/jpeg",
      buffer: Buffer.from("not a photo"),
    });
    await part.getByText(failed).waitFor();
    await part.getByRole("img", { name: own }).waitFor();
    assert.deepEqual(sent, []);
    await page.close();
  }
});

test("a product turns by dragging, on touch and from the keyboard", async (t) => {
  const { origin, close } = await startShop();
  t.after(close);
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  t.after(() => browser.close());
  for (const [touch, reducedMotion] of [
    [false, "no-preference"],
    [true, "no-preference"],
    [false, "reduce"],
  ]) {
    const page = await browser.newPage({
      viewport: { width: touch ? 390 : 1280, height: 800 },
      hasTouch: touch,
      isMobile: touch,
      reducedMotion,
    });
    page.setDefaultTimeout(15000);
    await page.goto(origin + "/en/product/photo-print");
    await page.waitForLoadState("networkidle");
    const angle = () =>
      page
        .locator(".turn-stage")
        .evaluate((el) =>
          parseFloat(getComputedStyle(el).getPropertyValue("--ry")),
        );
    const until = (low, high) =>
      page.waitForFunction(
        ([low, high]) => {
          const now = parseFloat(
            getComputedStyle(
              document.querySelector(".turn-stage"),
            ).getPropertyValue("--ry"),
          );
          return now >= low && now <= high;
        },
        [low, high],
      );
    assert.equal(await angle(), -26);
    if (!touch) {
      const order = page.getByRole("main").getByRole("link", {
        name: "Upload photos",
      });
      const box = await order.first().boundingBox();
      assert.ok(box.y + box.height < 800);
    }
    const stage = await page.locator(".turn-stage").boundingBox();
    const x = stage.x + stage.width / 2;
    const y = stage.y + stage.height / 2;
    if (touch) {
      const cdp = await page.context().newCDPSession(page);
      const swipe = async (dx, dy) => {
        const top = await page.locator(".turn-stage").boundingBox();
        const from = Math.min(top.y + top.height / 2, 700);
        const send = (type, step) =>
          cdp.send("Input.dispatchTouchEvent", {
            type,
            touchPoints:
              step === undefined
                ? []
                : [{ x: x + dx * step, y: from + dy * step }],
          });
        await send("touchStart", 0);
        for (let step = 0.1; step <= 1; step += 0.1)
          await send("touchMove", step);
        await send("touchEnd");
      };
      await swipe(120, 0);
      await until(0, 30);
      assert.equal(await page.evaluate(() => scrollY), 0);
      await swipe(0, -300);
      await page.waitForFunction(() => scrollY > 100);
    } else {
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + 150, y, { steps: 5 });
      await page.mouse.up();
      await until(20, 24);
      // The back never shows, however far it is dragged.
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + 600, y, { steps: 5 });
      await page.mouse.up();
      await until(65.5, 66);
      const left = page.getByRole("button", { name: "Turn left" });
      const right = page.getByRole("button", { name: "Turn right" });
      assert.equal(await right.getAttribute("aria-disabled"), "true");
      await left.focus();
      for (const stop of [62, 26, 0, -26, -62]) {
        await page.keyboard.press("Enter");
        await until(stop - 0.1, stop + 0.1);
      }
      assert.equal(await left.getAttribute("aria-disabled"), "true");
      assert.ok(await left.evaluate((el) => el === document.activeElement));
    }
    await page.close();
  }
});

test("home previews separate products without a size comparison", async (t) => {
  const { origin, close } = await startShop({ preview: true });
  t.after(close);
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  t.after(() => browser.close());
  for (const [path, looks, title, steps] of [
    [
      "/en",
      ["Glossy photo", "Matte photo"],
      "Products and sizes",
      "Three steps and you’re done",
    ],
    [
      "/sk",
      ["Lesklá fotka", "Matná fotka"],
      "Rôzne produkty a rozmery",
      "Tri kroky a hotovo",
    ],
  ]) {
    const page = await browser.newPage();
    await page.goto(origin + path + "/design/home");
    await page.waitForLoadState("networkidle");
    const ranges = page.locator(".range");
    assert.equal(await ranges.count(), 4);
    for (const [i, material] of ["panel", "canvas"].entries()) {
      const row = ranges.nth(i);
      assert.equal(
        await row.locator(`[data-material=${material}]`).count(),
        material === "panel" ? 1 : 2,
      );
      await row.getByRole("button").last().click();
      await row.locator(".range-wall > .photo").waitFor();
    }
    const magnets = ranges.last();
    assert.equal(
      await magnets.locator("h2").textContent(),
      path === "/sk" ? "Magnetky" : "Photo magnets",
    );
    assert.doesNotMatch(await magnets.innerText(), /Pripravujeme|Coming soon/);
    assert.equal(await magnets.locator('[data-material="magnet"]').count(), 4);
    const magnet = magnets.locator('[data-material="magnet"]').first();
    assert.equal(await magnet.locator(".p3-side").count(), 4);
    assert.ok(
      await magnet
        .locator(".p3-side")
        .first()
        .evaluate((el) => el.offsetWidth > 0),
    );
    assert.equal(
      await magnet
        .locator(".p3-front")
        .evaluate((el) => getComputedStyle(el).backgroundColor),
      "rgb(23, 24, 26)",
    );
    await magnets.getByRole("button").last().click();
    assert.equal(await magnet.getAttribute("data-finish"), "matte");
    assert.equal(await page.locator('#sizes, a[href$="#sizes"]').count(), 0);
    const range = ranges.nth(2);
    for (const [index, look] of looks.entries()) {
      const button = range.getByRole("button", { name: look, exact: true });
      await button.click();
      assert.equal(await button.getAttribute("aria-pressed"), "true");
      const prints = range.locator(
        [
          "[data-material=paper][data-finish=glossy]",
          "[data-material=paper][data-finish=matte]",
        ][index],
      );
      assert.equal(await prints.count(), 3);
    }
    const headings = await page
      .getByRole("heading", { level: 2 })
      .allInnerTexts();
    assert.ok(!headings.includes(title));
    assert.ok(headings.includes(steps));
    await page.close();
  }
});

test("every material has its own moment on the product page", async (t) => {
  const { origin, close } = await startShop({ preview: true });
  t.after(close);
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  t.after(() => browser.close());
  for (const [touch, reducedMotion] of [
    [false, "no-preference"],
    [true, "no-preference"],
    [false, "reduce"],
  ]) {
    const still = reducedMotion === "reduce";
    const page = await browser.newPage({
      viewport: { width: touch ? 390 : 1280, height: 800 },
      hasTouch: touch,
      isMobile: touch,
      reducedMotion,
    });
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(origin + "/en/design/product");
    await page.waitForLoadState("networkidle");
    const show = (name) =>
      page.locator(".design-switch").getByRole("button", { name }).click();
    const centre = () =>
      page
        .locator(".show-stage")
        .evaluate((el) => el.scrollIntoView({ block: "center" }));

    // Paper: one slider from matte to glossy.
    const slider = page.getByRole("slider", {
      name: "Compare glossy and matte",
    });
    const share = async () => Number(await slider.inputValue());
    const shows = (value) =>
      page.waitForFunction(
        (value) =>
          Math.abs(
            document
              .querySelector(".finish-print")
              .style.getPropertyValue("--w") *
              100 -
              value,
          ) < 0.6,
        value,
      );
    await centre();
    // It sways once by itself, then rests in the middle again.
    if (!still) await page.waitForTimeout(2600);
    await shows(50);
    await slider.focus();
    await page.keyboard.press("ArrowRight");
    await shows(55);
    assert.match(await slider.getAttribute("aria-valuetext"), /^55%/);
    await page.keyboard.press("Home");
    await shows(0);
    await page.getByRole("button", { name: "Glossy", exact: true }).click();
    await shows(100);
    await page.getByRole("button", { name: "Matte", exact: true }).click();
    await shows(0);
    await centre();
    const print = await page.locator(".finish-print").boundingBox();
    const y = print.y + print.height * 0.6;
    if (touch) {
      const cdp = await page.context().newCDPSession(page);
      const swipe = async (from, dx, dy) => {
        const send = (type, step) =>
          cdp.send("Input.dispatchTouchEvent", {
            type,
            touchPoints:
              step === undefined
                ? []
                : [{ x: from + dx * step, y: y + dy * step }],
          });
        await send("touchStart", 0);
        for (let step = 0.1; step <= 1.01; step += 0.1)
          await send("touchMove", step);
        await send("touchEnd");
      };
      await swipe(print.x + 2, print.width * 0.7, 0);
      assert.ok(Math.abs((await share()) - 70) < 4, String(await share()));
      // Dragging up on the photo still scrolls the page.
      const before = await page.evaluate(() => scrollY);
      await swipe(print.x + print.width / 2, 0, -250);
      await page.waitForFunction((y) => scrollY > y + 100, before);
    } else {
      await page.mouse.move(print.x + 2, y);
      await page.mouse.down();
      await page.mouse.move(print.x + print.width * 0.7, y, { steps: 5 });
      await page.mouse.up();
      assert.ok(Math.abs((await share()) - 70) < 2, String(await share()));
      // The line is where the pointer let go.
      await page.waitForFunction(
        (x) => {
          const knob = document
            .querySelector(".finish-knob")
            .getBoundingClientRect();
          return Math.abs(knob.x + knob.width / 2 - x) < 8;
        },
        print.x + print.width * 0.7,
      );
    }

    // Canvas: the camera flies down to the threads, once.
    await show("Canvas");
    await centre();
    const spot = (id) =>
      page.locator(`.zoom[data-spot=${id}]`).waitFor({ state: "attached" });
    if (still) {
      await page.waitForTimeout(900);
      await spot("whole");
    } else await spot("weave");
    const corner = page.getByRole("button", { name: "Corner", exact: true });
    await corner.focus();
    await page.keyboard.press("Enter");
    await spot("corner");
    assert.equal(await corner.getAttribute("aria-pressed"), "true");
    await page.getByText("the corner stays soft").waitFor();
    await page.waitForTimeout(still ? 50 : 1700);
    const scale = await page
      .locator(".zoom-in")
      .evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).a);
    assert.ok(scale > 2.5);

    // Panel: turns with the page and ends with its edge towards the visitor.
    await show("Panels");
    const edge = () =>
      page
        .locator(".board-turn")
        .evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m13);
    const place = (part) =>
      page.locator(".show-stage").evaluate((el, part) => {
        const box = el.getBoundingClientRect();
        window.scrollBy(0, box.top + box.height / 2 - innerHeight * part);
      }, part);
    await place(0.9);
    await page.waitForTimeout(300);
    const start = await edge();
    await place(0.3);
    await page.waitForTimeout(300);
    const end = await edge();
    assert.ok(end > 0.7, String(end));
    assert.ok(still ? start === end : start < 0, String(start));

    // No picture: nothing is said about the material.
    await show("Without a picture");
    await page.locator(".show[data-show=other]").waitFor();
    assert.equal(await page.locator(".show-stage.appear img").count(), 2);
    await page.getByRole("heading", { name: "It starts with" }).waitFor();
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    );
    assert.deepEqual(errors, []);
    await page.close();
  }
});

test("the official guarantee notice opens in full wherever people decide", async (t) => {
  const { origin, close } = await startShop({ preview: true });
  t.after(close);
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(20000);
  const check = async (area, sk) => {
    await area
      .getByRole("button", {
        name: sk
          ? "Vaše práva zo zákonnej záruky"
          : "Your legal guarantee rights",
      })
      .first()
      .click();
    const dialog = page.getByRole("dialog");
    const notice = dialog.getByRole("img", {
      name: sk ? /ZÁKONNÁ ZÁRUKA/ : /LEGAL GUARANTEE/,
    });
    await notice.evaluate((image) => image.decode());
    const size = await notice.evaluate((image) => ({
      source: image.src,
      shown: image.clientWidth,
      ratio: image.clientHeight / image.clientWidth,
    }));
    assert.ok(size.source.endsWith(`/legal/guarantee-${sk ? "sk" : "en"}.svg`));
    // The whole notice, unstretched and big enough to read on a phone.
    assert.ok(size.shown >= 600, String(size.shown));
    assert.ok(Math.abs(size.ratio - 841.89 / 595.28) < 0.01);
    assert.equal(
      await dialog.locator('a[href^="https://europa.eu/youreurope/"]').count(),
      1,
    );
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    const box = await dialog.boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= 390, JSON.stringify(box));
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "detached" });
  };
  await page.goto(origin + "/sk/kontakt");
  await check(page.locator("footer"), true);
  await page.goto(origin + "/en/product/photo-print");
  await check(page.locator("main"), false);
  await page.goto(origin + "/sk");
  await page.getByText("Môžem objednávku vrátiť?").click();
  await check(page.locator("main"), true);
});

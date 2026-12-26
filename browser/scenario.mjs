// Runs unchanged in Cloudflare Browser Run and in local Chromium.
// Keep this function self-contained. No config, cookies or headers in output.
export async function scenario({ page, context, browser }, options) {
  const { origin, headers, cart, sessions, suite, screenshot } = options;
  const passed = [],
    network = [],
    warnings = [];
  let step = "start",
    status = 0,
    errors = 0,
    image;
  try {
    page.setDefaultTimeout(9000);
    page.on("pageerror", () => errors++);
    page.on("response", (r) => {
      if (r.request().isNavigationRequest()) status = r.status();
      const path = new URL(r.url()).pathname;
      if (
        path.startsWith("/api/s3/") ||
        r.request().method() === "POST" ||
        r.status() >= 400
      )
        network.push([
          r.request().method(),
          path.startsWith("/api/s3/")
            ? path.split("/")[3]
            : r.request().resourceType(),
          r.status(),
        ]);
    });
    const client = await context.newCDPSession(page);
    if (headers) {
      // Service token headers are required on every request. CDP overrides
      // apply to just this hop. Re-check the exact origin on every redirect.
      client.on("Fetch.requestPaused", async ({ requestId, request }) => {
        if (new URL(request.url).origin !== origin)
          return client.send("Fetch.failRequest", {
            requestId,
            errorReason: "BlockedByClient",
          });
        const entries = Object.entries({ ...request.headers, ...headers }).map(
          ([name, value]) => ({ name, value }),
        );
        await client.send("Fetch.continueRequest", {
          requestId,
          headers: entries,
        });
      });
      await client.send("Fetch.enable", { patterns: [{ urlPattern: "*" }] });
    }
    const check = (ok) => {
      if (!ok) throw Error(step);
    };
    const visit = async (path) => {
      let result;
      for (let attempt = 0; attempt < 5; attempt++) {
        result = await page.goto(origin + path, {
          waitUntil: "domcontentloaded",
        });
        if (![401, 403].includes(result?.status()) || passed.length) break;
        // Allow a new Access policy to propagate to the browser's edge.
        await page.waitForTimeout(1000 * (attempt + 1));
      }
      check(result?.ok() && new URL(page.url()).origin === origin);
      await page.locator("main").waitFor();
    };
    const cookie = (name, value) =>
      context.addCookies([
        {
          name,
          value,
          url: origin + "/",
          secure: !!headers,
          httpOnly: true,
          sameSite: "Lax",
        },
      ]);
    if (cart) await cookie("cartId", cart);
    if (suite === "roles") {
      step = "guest redirected to sign in";
      await visit("/en/products");
      await page.locator('main input[type="email"]').waitFor();
      passed.push(step);
      for (const role of ["customer", "admin"]) {
        step = role + " profile";
        await cookie("__Secure-authjs.session-token", sessions[role]);
        await visit("/en/auth");
        await page
          .getByRole("heading", {
            name:
              role === "admin"
                ? /^Pixea test admin\s*Admin$/
                : /^Pixea test customer$/,
            level: 1,
          })
          .waitFor();
        passed.push(step);
        step = role + " permissions";
        await visit("/en/products");
        if (role === "admin")
          await page
            .getByRole("heading", { name: "Product administration" })
            .waitFor();
        else check(new URL(page.url()).pathname.endsWith("/auth"));
        passed.push(step);
      }
    } else {
      for (const [locale, path, title, width] of [
        ["sk", "/sk/objednavka", "Objednávka", 390],
        ["en", "/en/order", "Order", 1280],
      ]) {
        step = locale + " cart at " + width + "px";
        await page.setViewportSize({ width, height: 844 });
        await visit(path);
        await page.getByRole("heading", { name: title, exact: true }).waitFor();
        check((await page.locator("html").getAttribute("lang")) === locale);
        await page
          .locator('main input[type="file"]')
          .waitFor({ state: "attached" });
        check(
          (await page
            .locator(
              "main #settings, main textarea, main select, main [role=radio]",
            )
            .count()) === 0,
        );
        check(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth + 1,
          ),
        );
        const active = (await context.cookies(origin)).find(
          (c) => c.name === "cartId",
        );
        check(active?.httpOnly && (!cart || active.value === cart));
        passed.push(step);
      }
      step = "guest uploader";
      const input = page.locator('main input[type="file"]').first();
      passed.push(step);
      if (screenshot && suite === "smoke") {
        image = (
          await client.send("Page.captureScreenshot", {
            format: "jpeg",
            quality: 55,
            clip: { x: 0, y: 0, width: 1280, height: 844, scale: 0.6 },
          })
        ).data;
      }
      if (suite === "upload" || suite === "order") {
        step = "synthetic photo and thumbnail";
        await input.evaluate((el) => {
          const canvas = document.createElement("canvas");
          canvas.width = 320;
          canvas.height = 240;
          const draw = canvas.getContext("2d");
          draw.fillStyle = "#266b8b";
          draw.fillRect(0, 0, 320, 240);
          draw.fillStyle = "#fdbd33";
          draw.fillRect(24, 56, 96, 96);
          const data = atob(canvas.toDataURL("image/jpeg").split(",")[1]);
          const files = new DataTransfer();
          files.items.add(
            new File(
              [Uint8Array.from(data, (c) => c.charCodeAt(0))],
              "pixea-synthetic.jpg",
              { type: "image/jpeg" },
            ),
          );
          el.files = files.files;
          el.dispatchEvent(new Event("change", { bubbles: true }));
        });
        const loaded = async () =>
          page.waitForFunction(
            () =>
              Array.from(document.querySelectorAll("main img")).some(
                (img) =>
                  img.src.includes("/api/s3/thumbnail/") &&
                  img.complete &&
                  img.naturalWidth > 0,
              ),
            undefined,
            { timeout: 20000 },
          );
        await loaded();
        passed.push(step);
        if (suite === "order") {
          step = "order request available";
          const main = page.locator("main");
          await main
            .getByRole("textbox", { name: "Your request" })
            .fill("Two matte 10 × 15 cm prints, please.");
          passed.push(step);
          step = "interpret one synthetic order";
          const start = Date.now();
          const response = page.waitForResponse(
            (r) => r.url() === origin + "/api/order-intent",
            { timeout: 16000 },
          );
          await main.getByRole("button", { name: "Prepare my order" }).click();
          const reply = await response;
          check(reply.ok());
          passed.push(step + " in " + (Date.now() - start) + " ms");
          step = "review two matte 10 × 15 prints with price";
          const apply = main.getByRole("button", {
            name: "Use these settings",
          });
          await apply.waitFor();
          await main.getByText("2 prints", { exact: true }).waitFor();
          await main
            .getByText("One photo may look blurry at this size.")
            .waitFor();
          await main.getByText(/10\s*×\s*15 cm.*Matte/i).waitFor();
          await main
            .locator("strong")
            .filter({ hasText: "€" })
            .first()
            .waitFor();
          passed.push(step + " in " + (Date.now() - start) + " ms");
          step = "accept quote and open delivery";
          await apply.click();
          await main.locator("input[name=phone]:enabled").waitFor();
          await main
            .locator('[aria-current="step"]')
            .filter({ hasText: "Delivery" })
            .waitFor();
          await main.getByRole("link", { name: "Edit item" }).waitFor();
          passed.push(step);
          if (screenshot)
            image = (
              await page.screenshot({ type: "jpeg", quality: 85 })
            ).toString("base64");
        }
        step = "photo persists after reload";
        await page.reload({ waitUntil: "domcontentloaded" });
        await loaded();
        passed.push(step);
      }
    }
    step = "browser exceptions";
    check(errors === 0);
    return { ok: true, passed, warnings, image };
  } catch (error) {
    if (!headers) console.error(error.message);
    if (screenshot && suite === "upload")
      image = (await page.screenshot({ type: "jpeg", quality: 45 })).toString(
        "base64",
      );
    return {
      ok: false,
      step,
      status,
      errors,
      passed,
      warnings,
      image,
      network,
    };
  } finally {
    if (headers) await browser.close();
  }
}

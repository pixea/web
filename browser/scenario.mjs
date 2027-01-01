// Runs unchanged in Cloudflare Browser Run and in local Chromium.
// Keep this function self-contained. No config, cookies or headers in output.
export async function scenario({ page, context, browser }, options) {
  const { origin, headers, cart, sessions, suite, screenshot } = options;
  const passed = [],
    network = [],
    warnings = [];
  const batch = suite === "batch";
  const measurements = batch
    ? {
        visits: [],
        requests: 0,
        failed: 0,
        failures: [],
        cancelledAfterResponse: 0,
        uploads: 0,
        thumbnails: 0,
        accessRetries: 0,
      }
    : undefined;
  const pending = new Set();
  let step = "start",
    status = 0,
    errors = 0,
    uploadStart,
    image;
  try {
    page.setDefaultTimeout(9000);
    page.on("pageerror", () => errors++);
    if (batch) {
      const received = new WeakSet();
      page.on("response", (response) => {
        if (response.ok()) received.add(response.request());
      });
      page.on("request", (r) => {
        measurements.requests++;
        if (
          r.method() === "POST" ||
          new URL(r.url()).pathname.startsWith("/api/s3/")
        )
          pending.add(r);
      });
      page.on("requestfinished", (r) => pending.delete(r));
      page.on("requestfailed", (r) => {
        pending.delete(r);
        const path = new URL(r.url()).pathname;
        const storage = path.startsWith("/api/s3/");
        if (!storage && r.method() === "GET" && !r.isNavigationRequest())
          return;
        if (
          !storage &&
          r.failure()?.errorText === "net::ERR_ABORTED" &&
          received.has(r)
        )
          measurements.cancelledAfterResponse++;
        else {
          measurements.failed++;
          const kind = storage
            ? "photo"
            : path === "/api/order-timing"
              ? "timing"
              : r.resourceType();
          measurements.failures.push({
            step,
            kind,
            method: r.method(),
            aborted: r.failure()?.errorText === "net::ERR_ABORTED",
          });
        }
      });
    }
    page.on("response", (r) => {
      if (r.request().isNavigationRequest()) status = r.status();
      const path = new URL(r.url()).pathname;
      if (batch && path.startsWith("/api/s3/") && r.ok()) {
        if (r.request().method() === "PUT") {
          measurements.uploads++;
          measurements.lastUploadMs = Date.now() - uploadStart;
        }
        if (
          path.startsWith("/api/s3/thumbnail/") &&
          r.request().method() === "GET"
        )
          measurements.thumbnails++;
      }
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
      let start = Date.now();
      for (let attempt = 0; attempt < 5; attempt++) {
        result = await page.goto(origin + path, {
          waitUntil: "domcontentloaded",
        });
        if (![401, 403].includes(result?.status()) || passed.length) break;
        if (batch) measurements.accessRetries++;
        // Allow a new Access policy to propagate to the browser's edge.
        await page.waitForTimeout(1000 * (attempt + 1));
        start = Date.now();
      }
      check(result?.ok() && new URL(page.url()).origin === origin);
      await page.locator("main").waitFor();
      if (batch)
        measurements.visits.push({
          step,
          ms: Date.now() - start,
          status: result.status(),
        });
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
      for (const [role, heading] of [
        ["customer", /^Pixea test customer\s*Customer$/],
        ["admin", /^Pixea test admin\s*Customer\s*Admin$/],
        ["photographer", /^Pixea test photographer\s*Customer\s*Photographer$/],
        ["both", /^Pixea test both\s*Customer\s*Photographer\s*Admin$/],
      ]) {
        step = role + " profile";
        await cookie("__Secure-authjs.session-token", sessions[role]);
        await visit("/en/auth");
        await page
          .getByRole("heading", {
            name: heading,
            level: 1,
          })
          .waitFor();
        passed.push(step);
        step = role + " permissions";
        await visit("/en/products");
        if (role === "admin" || role === "both")
          await page
            .getByRole("heading", { name: "Product administration" })
            .waitFor();
        else check(new URL(page.url()).pathname.endsWith("/auth"));
        if (role === "photographer" || role === "both") {
          await visit("/en/gallery/manage");
          await page
            .getByRole("heading", { name: "My galleries", exact: true })
            .waitFor();
        }
        passed.push(step);
      }
    } else {
      for (const [locale, path, title, width] of [
        ["sk", "/sk/objednavka", "Objednávka", 390],
        ["en", "/en/order", "Order", 1280],
      ]) {
        await page.setViewportSize({ width, height: 844 });
        if (batch) {
          const prefix = locale === "sk" ? "/sk/produkt/" : "/en/product/";
          step = locale + " catalog";
          await visit("/" + locale);
          const product = await page
            .locator('a[href^="' + prefix + '"]')
            .first()
            .getAttribute("href");
          check(product?.startsWith(prefix));
          for (const [label, target] of [
            ["product", product],
            ["order", path],
          ]) {
            await client.send("Network.clearBrowserCache");
            for (const cache of ["fresh", "warm"]) {
              step = locale + " " + label + " " + cache;
              await visit(target);
              await page.waitForLoadState("load");
              if (label === "product")
                await page
                  .locator('main a[href*="?productId="]')
                  .first()
                  .waitFor();
              else
                await page
                  .locator('main input[type="file"]')
                  .first()
                  .waitFor({ state: "attached" });
            }
          }
        }
        step = locale + " cart at " + width + "px";
        if (!batch) await visit(path);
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
      if (suite === "upload" || batch || suite === "order") {
        step = batch
          ? "six photos and thumbnails"
          : "synthetic photo and thumbnail";
        const count = batch ? 6 : 1;
        uploadStart = Date.now();
        await input.evaluate((el, count) => {
          const canvas = document.createElement("canvas");
          canvas.width = 320;
          canvas.height = 240;
          const draw = canvas.getContext("2d");
          draw.fillStyle = "#266b8b";
          draw.fillRect(0, 0, 320, 240);
          draw.fillStyle = "#fdbd33";
          draw.fillRect(24, 56, 96, 96);
          const files = new DataTransfer();
          for (let index = 0; index < count; index++) {
            if (count > 1) draw.fillRect(144 + index * 20, 60, 8, 90);
            const data = atob(canvas.toDataURL("image/jpeg").split(",")[1]);
            files.items.add(
              new File(
                [Uint8Array.from(data, (c) => c.charCodeAt(0))],
                count === 1
                  ? "pixea-synthetic.jpg"
                  : "pixea-synthetic-" + index + ".jpg",
                { type: "image/jpeg" },
              ),
            );
          }
          el.files = files.files;
          el.dispatchEvent(new Event("change", { bubbles: true }));
        }, count);
        const main = page.locator("main");
        await main
          .locator("#files li")
          .nth(count - 1)
          .waitFor();
        await main.getByRole("button", { name: "Continue" }).click();
        const request = main.getByRole("textbox", { name: "Your request" });
        await request.or(main.locator("#settings")).first().waitFor();
        const guided = await request.isVisible();
        // Every photo is one tap away from the settings and the delivery step.
        const open = async () => {
          const edit = page
            .locator("main")
            .getByRole("link", { name: "Edit item" });
          const all = page
            .locator("main")
            .getByRole("button", { name: "Edit photos" })
            .last();
          await edit.or(all).first().waitFor();
          if (await edit.isVisible()) await edit.click();
          await all.click();
          await page.locator("main #photos").waitFor();
        };
        const loaded = async (expected = count) =>
          page.waitForFunction(
            (count) =>
              new Set(
                Array.from(document.querySelectorAll("main img"))
                  .filter(
                    (img) =>
                      img.src.includes("/api/s3/thumbnail/") &&
                      img.complete &&
                      img.naturalWidth > 0,
                  )
                  .map((img) => img.src),
              ).size === count,
            expected,
            { timeout: 20000 },
          );
        if (batch) {
          measurements.guided = guided;
          if (guided) {
            step = "six photos in the order prompt";
            await main
              .getByRole("progressbar")
              .waitFor({ state: "hidden", timeout: 20000 });
            await loaded();
            measurements.promptMs = Date.now() - uploadStart;
          }
        }
        if (!guided) await open();
        await loaded();
        if (batch) measurements.readyMs = Date.now() - uploadStart;
        passed.push(step);
        if (suite === "order") {
          step = "order request available";
          await request.fill("Two matte 10 × 15 cm prints, please.");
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
          const item = main.locator(".review-item");
          await item.waitFor();
          await item.getByText("2 prints", { exact: true }).waitFor();
          await item.getByText(/may look blurry/).waitFor();
          await item.getByText(/10\s*×\s*15 cm/).waitFor();
          await item.getByText(/Matte/).waitFor();
          await item
            .locator("strong")
            .filter({ hasText: "€" })
            .first()
            .waitFor();
          passed.push(step + " in " + (Date.now() - start) + " ms");
          step = "accept items and open delivery";
          await main
            .getByRole("button", { name: "Continue", disabled: false })
            .click();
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
        if (batch) {
          step = "finish requests before reload";
          const start = Date.now();
          while (pending.size && Date.now() - start < 9000)
            await page.waitForTimeout(50);
          measurements.settleMs = Date.now() - start;
          check(!pending.size);
        }
        step = batch
          ? "six originals after reload"
          : "photo persists after reload";
        const photos = page.locator('main img[src*="/api/s3/thumbnail/"]');
        const sources = () =>
          photos.evaluateAll((images) =>
            [...new Set(images.map((image) => image.src))].sort(),
          );
        const uploaded = suite === "order" ? undefined : await sources();
        const reloadStart = Date.now();
        const refreshed = await page.reload({ waitUntil: "domcontentloaded" });
        check(refreshed?.ok());
        if (suite === "order") await open();
        else if (guided) await request.waitFor();
        else {
          // A reload can land on print settings. Check the actual uploaded
          // thumbnails in both cases, even when the editor needs reopening.
          const panel = page.locator("main #photos");
          await panel.or(page.locator("main #settings")).first().waitFor();
          if (!page.url().endsWith("#photos") && !(await panel.isVisible())) {
            await open();
            passed.push("reopened photos from print settings");
          } else await panel.waitFor({ timeout: 20000 });
        }
        await loaded();
        if (uploaded)
          check(
            uploaded.length === count &&
              JSON.stringify(uploaded) === JSON.stringify(await sources()),
          );
        if (batch) measurements.reloadMs = Date.now() - reloadStart;
        passed.push(step);
      }
    }
    if (batch) {
      step = "six original uploads without HTTP failures";
      check(
        measurements.uploads === 6 &&
          !measurements.failed &&
          !network.some((row) => row[2] >= 400 && ![401, 403].includes(row[2])),
      );
      check(
        network.filter((row) => [401, 403].includes(row[2])).length ===
          measurements.accessRetries,
      );
      passed.push(step);
    }
    step = "browser exceptions";
    check(errors === 0);
    return { ok: true, passed, warnings, image, measurements };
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
      measurements,
    };
  } finally {
    if (headers) await browser.close();
  }
}

import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
const email = "buyer" + Date.now() + "@example.test";

async function upload(page: Page, files = ["public/products/photo.jpg"]) {
  await page.locator('input[type="file"]').last().setInputFiles(files);
  await expect(
    page.locator("[data-testid='photo-grid'] img").first(),
  ).toBeVisible();
  await expect(page.locator("fieldset[disabled]")).toHaveCount(0);
}
async function mail(address: string, match: string, after: number) {
  let result = "";
  await expect
    .poll(() => {
      const log = readFileSync(process.env.PIXEA_MAIL_LOG!, "utf8").slice(
        after,
      );
      result =
        log
          .split("\n")
          .reverse()
          .find(
            (line) =>
              line.includes("PIXEA_TEST_MAIL") &&
              line.includes(address) &&
              line.includes(match),
          ) ?? "";
      return result;
    })
    .not.toEqual("");
  return JSON.parse(
    result.slice(result.indexOf("{"), result.lastIndexOf("}") + 1),
  ).text as string;
}
async function login(page: Page, address: string, path = "/en/order") {
  const offset = readFileSync(process.env.PIXEA_MAIL_LOG!, "utf8").length;
  if (!page.url().includes("/en/auth?redirect="))
    await page.goto("/en/auth?redirect=" + encodeURIComponent(path));
  await page.locator("input[name=email]").fill(address);
  await page.locator("form button[type=submit]").first().click();
  await expect(page.locator("input[name=token]")).toBeVisible();
  const text = await mail(address, "", offset);
  const code = text
    .match(/\b[A-Z0-9]{4}-?[A-Z0-9]{4}\b/)?.[0]
    ?.replace("-", "");
  expect(code).toBeTruthy();
  await page.locator("input[name=token]").fill(code!);
  await page.locator("form button[type=submit]").click();
  await page.waitForURL("**" + path);
}
test("guest prints, checkout and receipt", async ({ page, browser }) => {
  await page.goto("/en/order");
  await upload(page, [
    "public/products/photo.jpg",
    "public/products/canvas.jpg",
  ]);
  await expect(page.locator("[data-testid='photo-grid'] img")).toHaveCount(2);
  await page
    .locator("[data-testid='photo-grid'] input[type=number]")
    .first()
    .fill("2");
  await page
    .locator("[data-testid='photo-grid'] input[type=number]")
    .first()
    .press("Enter");
  await expect(page.getByText("2 photos · 3 prints")).toBeVisible();
  await page
    .locator("[data-testid='photo-grid'] input[type=number]")
    .nth(1)
    .fill("3");
  await page
    .locator("[data-testid='photo-grid'] input[type=number]")
    .nth(1)
    .press("Enter");
  await expect(page.getByText("2 photos · 5 prints")).toBeVisible();
  await page.reload();
  await expect(page.getByText("2 photos · 5 prints")).toBeVisible();
  const photo = await page
    .locator("[data-testid='photo-grid'] img")
    .first()
    .getAttribute("src");
  expect((await page.request.get(photo!)).status()).toBe(200);
  const other = await browser.newPage();
  expect((await other.request.get(photo!)).status()).toBe(404);
  await page.getByRole("button", { name: "Delivery and payment" }).click();
  await page.locator("input[name=name]").fill("Test Buyer");
  await page.locator("input[name=phone]").fill("+421900000000");
  await page.locator("input[name=email]").fill(email);
  await page.getByLabel("Collection location").fill("Test Z-BOX 123");
  await expect(page.getByText("Pay on delivery")).toHaveCount(0);
  await page.getByRole("button", { name: "Review order" }).click();
  await page.getByRole("button", { name: "Place order and pay" }).click();
  await page.waitForURL("**/receipt/*");
  await expect(page.getByAltText("PAY by square")).toBeVisible();
  await expect(page.getByText("2 photos · 5 prints")).toBeVisible();
  expect((await other.request.get(page.url())).status()).toBe(404);
  if (process.env.PIXEA_MAIL_LOG) {
    const text = await mail(email, "/api/view/", 0);
    const link = text.match(/http[^\s]+\/api\/view\/[^\s]+/)?.[0]!;
    await other.goto(link);
    await expect(other).toHaveURL(page.url());
    const reused = await page.request.get(link, { maxRedirects: 0 });
    expect(reused.status()).toBe(303);
    expect(reused.headers().location).toContain("/en/auth?redirect=");
    expect(decodeURIComponent(reused.headers().location)).toContain(
      new URL(page.url()).pathname,
    );
    await other.goto("/en/auth?tab=orders");
    await expect(other.locator('a[href*="/receipt/"]')).toHaveCount(1);
  }
  await other.close();
});
test("existing and guest bags survive sign-in on another device", async ({
  page,
  browser,
}) => {
  test.skip(!process.env.PIXEA_MAIL_LOG);
  const address = "saved" + Date.now() + "@example.test";
  await page.goto("/en/order");
  await upload(page);
  await page
    .locator("[data-testid='photo-grid'] input[type=number]")
    .first()
    .fill("5");
  await page
    .locator("[data-testid='photo-grid'] input[type=number]")
    .first()
    .press("Enter");
  await expect(page.getByText("1 photo · 5 prints")).toBeVisible();
  await page.getByRole("button", { name: "Delivery and payment" }).click();
  await page.locator("input[name=name]").fill("Guest Buyer");
  await page.getByLabel("Collection location").fill("Test Z-BOX 456");
  await page.getByText("Sign in to save your bag").click();
  await page.waitForURL("**/en/auth?redirect=*");
  await login(page, address, "/en/order?step=checkout");
  await expect(page.locator("input[name=name]")).toHaveValue("Guest Buyer");
  await expect(page.getByLabel("Collection location")).toHaveValue(
    "Test Z-BOX 456",
  );
  await page.getByText("Edit photos").click();
  await expect(page.locator("[data-testid='cart-photos'] img")).toHaveCount(1);
  const second = await browser.newPage();
  await second.goto("/sk/objednavka");
  await upload(second);
  await login(second, address);
  await expect(second.locator("[data-testid='cart-photos'] img")).toHaveCount(
    2,
  );
  await expect(second.getByText("1 photo · 5 prints")).toBeVisible();
  for (const image of await second
    .locator("[data-testid='cart-photos'] img")
    .all()) {
    expect(
      (await second.request.get((await image.getAttribute("src"))!)).status(),
    ).toBe(200);
  }
  await page.reload();
  await expect(page.locator("[data-testid='cart-photos'] img")).toHaveCount(2);
  await second.close();
});
test("gallery download, pay on delivery, staff review, feedback and reward", async ({
  page,
  browser,
}) => {
  test.skip(!process.env.PIXEA_MAIL_LOG);
  test.setTimeout(600000);
  const customer = "gallery" + Date.now() + "@example.test";
  await login(page, "staff@example.test", "/en/gallery");
  await page.getByLabel("Gallery title").fill("Sample gallery");
  await page.getByRole("button", { name: "Create gallery" }).click();
  await page.waitForURL("**/gallery/manage/*");
  await page
    .locator('input[type="file"]')
    .setInputFiles("public/products/custom.jpg");
  await expect(page.getByText("custom.jpg")).toBeVisible();
  await page.getByRole("button", { name: "Share gallery" }).click();
  const client = await browser.newPage();
  await client.goto(await page.getByLabel("Client link").inputValue());
  await expect(client.locator('input[type="file"]')).toHaveCount(0);
  const download = await client
    .getByRole("link", { name: "Download photo", exact: true })
    .getAttribute("href");
  expect(
    await client.evaluate(
      async (href) => (await fetch(href)).status,
      download!,
    ),
  ).toBe(200);
  await expect(client.getByText("20% off prints")).toBeVisible();
  await expect(client.locator("s")).toHaveText("€0.25");
  await client.getByRole("button", { name: "Order prints" }).click();
  await expect(client.getByText("Gallery discount 20% · −€0.05")).toBeVisible();
  await expect(client.locator("input[type=file]")).toHaveCount(0);
  await expect(client.getByTestId("photo-grid").locator("img")).toHaveCount(1);
  await client.getByRole("button", { name: "Delivery and payment" }).click();
  await client.locator("input[name=name]").fill("Cash Buyer");
  await client.locator("input[name=phone]").fill("+421900000000");
  await client.locator("input[name=email]").fill(customer);
  await client.getByText("Staffed pickup point").first().click();
  await client.getByLabel("Collection location").fill("Sample office");
  await client.getByText("Pay on delivery").first().click();
  await client.getByRole("button", { name: "Review order" }).click();
  await client.getByRole("button", { name: "Place order and pay" }).click();
  await client.waitForURL("**/receipt/*");
  await expect(client.getByAltText("PAY by square")).toHaveCount(0);
  await expect(client.getByText(/Pay on delivery ·/)).toBeVisible();
  await expect(client.getByText("Gallery discount 20% · −€0.05")).toBeVisible();
  await expect(client.getByText("€0.20", { exact: true })).toBeVisible();
  const orderId = client.url().split("/").pop();
  await page.goto("/en/orders");
  await page.locator("input[name=values]").fill("5");
  await page.getByRole("button", { name: "Save rewards" }).click();
  await page.waitForLoadState("networkidle");
  await page.locator('a[href$="' + orderId + '"]').click();
  await expect(page.getByText("Cash Buyer")).toBeVisible();
  await expect(page.getByText("Gallery discount 20% · −€0.05")).toBeVisible();
  expect((await page.request.get("/api/download/" + orderId)).status()).toBe(
    200,
  );
  await page.getByRole("button", { name: /Confirm actual cost/ }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.locator("select[name=status]").selectOption("delivered");
  await page.locator("input[name=paid]").check();
  await page.locator("textarea[name=note]").fill("Thank you for ordering");
  await page.getByText("Save changes").click();
  await expect(
    page.getByText("Thank you for ordering", { exact: true }).first(),
  ).toBeVisible();
  await mail(customer, "Thank you for ordering", 0);
  await client.reload();
  await client.locator('input[name=rating][value="1"]').check();
  await client.getByRole("button", { name: "Send feedback" }).click();
  await expect(client.getByText(/5% off/)).toBeVisible();
  await client.reload();
  await expect(client.getByText(/5% off/)).toBeVisible();
  await client.close();
});

test("product picker, print options, photo dialog and cart editing", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto("/en/order");
  await page.getByRole("link", { name: "Add item" }).click();
  await expect(
    page.getByRole("heading", { name: "Product selection" }),
  ).toBeVisible();
  await page.getByRole("button", { name: /Photo prints/ }).click();
  await expect(page.getByRole("radio", { name: /20 × 30/ })).toHaveCount(0);
  await upload(page);
  await page.getByRole("radio", { name: /20 × 30/ }).click();
  await expect(page.getByRole("radio", { name: "Glossy" })).toHaveCount(0);
  await page.getByText("More options", { exact: true }).click();
  await page.getByRole("radio", { name: "Glossy" }).click();
  await expect(page.getByRole("radio", { name: "Glossy" })).toBeChecked();
  await page.getByText("More options", { exact: true }).click();
  await page.getByRole("button", { name: "+ Apply to all" }).click();
  await expect(page.getByText("1 photo · 2 prints")).toBeVisible();
  await page.getByRole("button", { name: "Open photo.jpg" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  const link = await page
    .getByRole("link", { name: "Download" })
    .getAttribute("href");
  expect((await page.request.get(link!)).status()).toBe(200);
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("link", { name: "Back", exact: true }).click();
  await expect(page.getByText(/20 × 30 cm/)).toBeVisible();
  await page.locator("main a[href*='/order/item/']").click();
  await page.getByText("More options", { exact: true }).click();
  await expect(page.getByRole("radio", { name: "Glossy" })).toBeChecked();
  await expect(page.getByRole("radio", { name: /20 × 30/ })).toBeChecked();
  await page.getByRole("radio", { name: "Matte" }).click();
  await expect(page.getByRole("radio", { name: "Matte" })).toBeChecked();
  await page.getByRole("link", { name: "Back", exact: true }).click();
  await page.getByRole("button", { name: "Remove item" }).click();
  await expect(page.locator("input[type=file]")).toHaveCount(1);
});

test("Slovak product link and drag-and-drop use the selected product", async ({
  page,
}) => {
  await page.goto("/sk/produkt/fotoplatna");
  await page.locator('main a[href*="productId="]').click();
  await expect(page).toHaveURL(/objednavka\/polozka\//);
  await expect(page.getByRole("heading", { name: "Fotoplátno" })).toBeVisible();
  const data = await page.evaluateHandle(async () => {
    const transfer = new DataTransfer();
    const response = await fetch("/products/photo.jpg");
    transfer.items.add(
      new File([await response.blob()], "print.jpg", { type: "image/jpeg" }),
    );
    return transfer;
  });
  await page
    .locator("input[type=file]")
    .dispatchEvent("drop", { dataTransfer: data });
  await expect(page.getByTestId("photo-grid").locator("img")).toBeVisible();
  await expect(
    page.getByTestId("photo-grid").getByRole("spinbutton"),
  ).toHaveValue("1");
  await expect(page.getByRole("radio", { name: "30 × 40 cm" })).toBeChecked();
  await page.getByRole("link", { name: "Späť", exact: true }).click();
  await expect(page).toHaveURL(/\/sk\/objednavka$/);
  await expect(
    page.locator("main").getByText("Fotoplátno", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Doručenie a platba" }),
  ).toBeEnabled();
});

test("an editor can add photos, change product and remove the last photo", async ({
  page,
}) => {
  await page.goto("/en/order");
  await upload(page);
  await page
    .locator("input[type=file]")
    .setInputFiles("public/products/canvas.jpg");
  await expect(page.getByText("2 photos · 2 prints")).toBeVisible();
  await page.getByRole("button", { name: "+ Copies · photo.jpg" }).click();
  await expect(page.getByText("2 photos · 3 prints")).toBeVisible();
  await page.getByRole("button", { name: "Apply to all", exact: true }).click();
  await expect(page.getByText("2 photos · 2 prints")).toBeVisible();
  await page.getByText("More options", { exact: true }).click();
  await page.getByRole("combobox", { name: "Product" }).click();
  await page.getByRole("option", { name: "Photo canvas" }).click();
  await expect(
    page.getByRole("heading", { name: "Photo canvas" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Remove photo.jpg" }).click();
  await expect(
    page.getByText("1 photo · 1 print", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Remove canvas.jpg" }).click();
  await expect(page).toHaveURL(/\/en\/order$/);
  await expect(page.locator("input[type=file]")).toHaveCount(1);
  await expect(
    page.getByRole("button", { name: "Delivery and payment" }),
  ).toHaveCount(0);
});

test("studio address, client lightbox, selection archive and revocable links", async ({
  page,
  browser,
}) => {
  test.skip(!process.env.PIXEA_MAIL_LOG);
  await login(page, "staff@example.test", "/en/gallery");
  await page.locator("summary").first().click();
  await page.getByLabel("Studio name").fill("Bodka");
  const field = page.getByLabel("Studio address");
  if (await field.isEditable()) await field.fill("bodka");
  await page.getByRole("button", { name: "Save branding" }).click();
  await expect(page.getByText("Branding saved")).toBeVisible();
  await page.getByLabel("Gallery title").fill("River collection");
  await page.getByRole("button", { name: "Create gallery" }).click();
  await page.waitForURL("**/gallery/manage/*");
  await expect(page.getByLabel("Client link")).toHaveCount(0);
  await page
    .locator("input[type=file]")
    .setInputFiles(["public/products/photo.jpg", "public/products/canvas.jpg"]);
  await expect(page.getByText("canvas.jpg")).toBeVisible();
  await page.getByRole("button", { name: "Share gallery" }).click();
  const link = await page.getByLabel("Client link").inputValue();
  const url = new URL(link);
  expect(url.hostname).toBe("bodka.localhost");
  const message = page.getByLabel("Message for the client");
  await expect(message).toHaveValue(
    /Download the originals for free.*\n.*20% off/,
  );
  const body = "Anna & Martin, " + (await message.inputValue());
  await message.fill(body);
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.getByRole("button", { name: "Copy message with link" }).click();
  await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    body + "\n\n" + link,
  );
  await page.getByRole("button", { name: "Copy link" }).click();
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toBe(link);
  const visitor = await browser.newPage();
  await visitor.goto(link);
  await expect(
    visitor.getByRole("heading", { name: "River collection" }),
  ).toBeVisible();
  await expect(visitor.getByText("Bodka", { exact: true })).toBeVisible();
  await visitor.getByRole("button", { name: "photo.jpg", exact: true }).click();
  await visitor.keyboard.press("ArrowRight");
  await expect(
    visitor.getByRole("dialog").getByText("canvas.jpg"),
  ).toBeVisible();
  await visitor.keyboard.press("Escape");
  const zip = await visitor
    .getByRole("link", { name: "Download all", exact: true })
    .getAttribute("href");
  const original = await visitor
    .getByRole("link", { name: "Download original photo.jpg" })
    .getAttribute("href");
  const check = async (href: string) =>
    visitor.evaluate(async (input) => {
      const response = await fetch(input);
      return [response.status, response.headers.get("content-type")];
    }, href);
  expect(await check(zip!)).toEqual([200, "application/zip"]);
  expect(await check(original!)).toEqual([200, "image/jpeg"]);
  expect((await page.request.get(url.pathname)).status()).toBe(404);
  expect((await page.request.get(original!)).status()).toBe(404);
  expect((await page.request.get(zip!)).status()).toBe(404);
  await expect(
    visitor.getByRole("link", { name: "Download all" }),
  ).toBeInViewport();
  await visitor
    .getByRole("button", { name: "Add to favourites photo.jpg" })
    .click();
  await visitor.reload();
  await expect(visitor.getByText("Selected 1 / 2")).toBeVisible();
  await expect(
    visitor.getByRole("link", { name: "Download all" }),
  ).toHaveAttribute("href", zip!);
  await expect(
    visitor.getByRole("link", { name: "Download favourites" }),
  ).toHaveAttribute("href", original!);
  await visitor
    .getByRole("button", { name: "Print favourites (1)", exact: true })
    .click();
  await expect(
    visitor.getByText("Gallery discount 20% · −€0.05"),
  ).toBeVisible();
  await visitor.getByRole("button", { name: "+ Copies · photo.jpg" }).click();
  await expect(
    visitor.getByText("Gallery discount 20% · −€0.10"),
  ).toBeVisible();
  await expect(visitor.getByTestId("photo-grid").locator("img")).toHaveCount(1);
  await visitor.getByRole("button", { name: "Delivery and payment" }).click();
  await expect(visitor.getByLabel("Full name")).toBeVisible();
  await page.getByRole("button", { name: "Stop sharing" }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Stop sharing" })
    .click();
  await expect(page.getByText("Only you can see this draft.")).toBeVisible();
  expect((await check(original!))[0]).toBe(404);
  expect((await check(zip!))[0]).toBe(404);
  await visitor.reload();
  await expect(visitor.getByLabel("Full name")).toBeVisible();
  await expect(visitor.getByText(/Gallery discount/)).toHaveCount(0);
  await page.getByRole("button", { name: "Share gallery" }).click();
  expect(await page.getByLabel("Client link").inputValue()).not.toBe(link);
  expect((await check(original!))[0]).toBe(404);
  await visitor.close();
});

test("a larger batch keeps size and the live total within reach on a phone", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/en/order");
  const file = readFileSync("public/family.jpg");
  await page.locator("input[type=file]").setInputFiles(
    Array.from({ length: 6 }, (_, index) => ({
      name: "photo" + index + ".jpg",
      mimeType: "image/jpeg",
      buffer: file,
    })),
  );
  const expand = page.getByRole("button", { name: "Show all photos (6)" });
  await expect(expand).toBeVisible();
  const grid = page.getByTestId("photo-grid");
  await expect(grid.getByRole("spinbutton")).toHaveCount(2);
  await expect(
    page.getByRole("radio", { name: "10 × 15 cm" }),
  ).toBeInViewport();
  await expect(page.getByText("6 photos · 6 prints")).toBeInViewport();
  await expand.click();
  await expect(grid.getByRole("spinbutton")).toHaveCount(6);
  await page.getByRole("button", { name: "+ Copies · photo5.jpg" }).click();
  await expect(page.getByText("6 photos · 7 prints")).toBeInViewport();
  await page.getByRole("button", { name: "Show fewer photos" }).click();
  await expect(page.getByText("6 photos · 7 prints")).toBeInViewport();
  await page.reload();
  await expect(page.getByText("6 photos · 7 prints")).toBeVisible();
  await expand.click();
  await expect(grid.getByRole("spinbutton").last()).toHaveValue("2");
});

test("a lost acknowledgement never duplicates photos and a partial upload stays visible", async ({
  page,
}) => {
  test.skip(!process.env.PIXEA_MAIL_LOG);
  await page.goto("/en/order");
  let interruptions = 0;
  await page.route("**/api/s3/single-part", async (route) => {
    if (interruptions === 2) return route.continue();
    interruptions++;
    await route.fulfill({ status: 503, body: "Unavailable" });
  });
  let dropped = 0;
  await page.route("**/en/order", async (route) => {
    const req = route.request();
    if (dropped === 2 || !req.headers()["next-action"]) return route.continue();
    // Complete the write, but lose the response before the browser sees it.
    const response = await route.fetch();
    expect(response.status()).toBe(200);
    dropped++;
    await route.fulfill({
      status: 503,
      contentType: "text/plain",
      body: "Unavailable",
    });
  });
  await page.locator("input[type=file]").setInputFiles([
    {
      name: "family.jpg",
      mimeType: "image/jpeg",
      buffer: readFileSync("public/family.jpg"),
    },
    {
      name: "skip.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("unsupported"),
    },
  ]);
  await expect(
    page.getByText(/Couldn.t upload.*skip.txt.*other photos are saved/),
  ).toBeVisible();
  expect(interruptions).toBe(2);
  expect(dropped).toBe(2);
  await expect(
    page.getByText("1 photo · 1 print", { exact: true }),
  ).toBeVisible();
  await page.locator("main a[href*='/order/item/']").click();
  await expect(page.getByTestId("photo-grid").locator("img")).toHaveCount(1);
});

test("staff can set a gallery rate independently of the photographer’s own pricing", async ({
  page,
  browser,
}) => {
  test.skip(!process.env.PIXEA_MAIL_LOG);
  const partner = await browser.newPage();
  const address = "partner" + Date.now() + "@example.test";
  await login(partner, address);
  await login(page, "staff@example.test", "/en/users");
  await page
    .getByRole("row")
    .filter({ hasText: address })
    .getByRole("link", { name: "Edit" })
    .click();
  await page.waitForURL("**/en/users/*");
  const rate = page.getByLabel("Gallery print discount (%)");
  await expect(rate).toHaveValue("0");
  await page.locator("input[name=photographer]").check();
  async function save(percent: string) {
    await rate.fill(percent);
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(
      page
        .getByText("The action was successfully performed.", { exact: true })
        .first(),
    ).toBeVisible();
    await page.reload();
    await expect(rate).toHaveValue(percent);
    await expect(page.locator("input[name=reduction]")).toHaveValue("0");
  }
  await save("12");
  await partner.goto("/en/gallery");
  await partner.getByLabel("Gallery title").fill("Garden");
  await partner.getByRole("button", { name: "Create gallery" }).click();
  await partner.waitForURL("**/gallery/manage/*");
  await partner
    .locator('input[type="file"]')
    .setInputFiles("public/products/photo.jpg");
  await expect(partner.getByText("photo.jpg")).toBeVisible();
  await partner.getByRole("button", { name: "Share gallery" }).click();
  const client = await browser.newPage();
  await client.goto(await partner.getByLabel("Client link").inputValue());
  await expect(client.getByText("12% off prints")).toBeVisible();
  await expect(client.getByText("€0.22", { exact: true })).toBeVisible();
  await save("0");
  await partner.reload();
  await expect(partner.getByLabel("Message for the client")).not.toHaveValue(
    /% off/,
  );
  await client.reload();
  await expect(
    client.getByRole("link", { name: "Download photo", exact: true }),
  ).toBeVisible();
  await expect(client.getByText(/% off prints/)).toHaveCount(0);
  await expect(client.getByText("€0.25", { exact: true })).toBeVisible();
  await client.close();
  await partner.close();
});

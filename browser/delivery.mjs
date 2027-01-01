import test from "node:test";
import assert from "node:assert/strict";
import { purchase } from "./purchase.mjs";

const points = [
  { id: "Z101", label: "Hlavná 12, 080 01 Prešov" },
  { id: "Z102", label: "Školská 3, 080 05 Prešov" },
  { id: "Z103", label: "Dukelská 5, 087 01 Giraltovce" },
  ...Array.from({ length: 20 }, (_, i) => ({
    id: "Z" + (200 + i),
    label: `Záhradná ${i + 1}, 040 01 Košice`,
  })),
];
const dir = process.env.CHECKOUT_SHOTS;

for (const locale of ["sk", "en"]) {
  test(
    locale +
      " searches local Z-BOXes, replaces a stale location and keeps the bag",
    async (t) => {
      const {
        db,
        customer: page,
        errors,
      } = await purchase(t, dir, { points, hasTouch: true });
      const sk = locale === "sk";
      const main = page.locator("main");
      const file = {
        id: "photo",
        name: "Summer.jpg",
        s3Key: "test/summer",
        pieces: 2,
        size: 4,
        hasThumbnail: false,
      };
      const cart = {
        id: crypto.randomUUID(),
        saved: new Date().toISOString(),
        items: [
          {
            id: "prints",
            productId: "sample",
            size: { dimensions: [100, 150] },
            configuration: [],
            files: { items: [file], pieces: 1 },
          },
        ],
      };
      await db
        .prepare("UPDATE user SET cart=? WHERE id='customer'")
        .bind(JSON.stringify(cart))
        .run();
      await page.setViewportSize({ width: sk ? 390 : 320, height: 844 });
      if (!sk) await page.emulateMedia({ colorScheme: "dark" });
      await page.goto(sk ? "/sk/objednavka?bag=1" : "/en/order?bag=1");
      const input = main.getByRole("searchbox");
      const review = main.getByRole("button", {
        name: sk ? "Skontrolovať objednávku" : "Review order",
      });
      const shot = async (name) => {
        await main
          .locator("legend")
          .filter({ hasText: sk ? /^Doručenie$/ : /^Delivery$/ })
          .evaluate((el) =>
            window.scrollBy(0, el.getBoundingClientRect().top - 98),
          );
        assert.ok(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        );
        if (dir)
          await page.screenshot({
            path: dir + "/" + locale + "-pickup-" + name + ".png",
            animations: "disabled",
          });
      };
      await input.fill("Turany");
      await main.getByText(sk ? /Nenašli sme/ : /No location/).waitFor();
      await review.click();
      assert.equal(await input.getAttribute("aria-invalid"), "true");
      assert.ok(await input.evaluate((el) => document.activeElement === el));
      await input.fill("presov");
      await main.getByRole("button", { name: points[1].label }).waitFor();
      await shot("search");
      await input.fill("08005");
      await input.press("Enter");
      await main.getByText(points[1].label, { exact: true }).waitFor();
      const edit = main.getByRole("button", {
        name: sk ? /Upraviť výber/ : /Edit pickup/,
      });
      const cancel = main.getByRole("button", {
        name: sk ? "Zrušiť" : "Cancel",
        exact: true,
      });
      const savedPoint = () =>
        page.evaluate(
          () =>
            JSON.parse(sessionStorage.getItem("pixea.checkout")).values.point,
        );
      const waitForFocus = (control) =>
        control.and(page.locator(":focus")).waitFor();
      await edit.tap();
      await input.waitFor();
      assert.equal(await savedPoint(), points[1].id);
      await input.fill("giraltovce");
      await shot("edit");
      await cancel.tap();
      await waitForFocus(edit);
      assert.equal(await savedPoint(), points[1].id);
      await shot("kept");
      await edit.press("Enter");
      await waitForFocus(input);
      assert.equal(await input.inputValue(), "");
      await input.fill("presov");
      await input.press("Enter");
      const first = main.getByRole("button", { name: points[0].label });
      await waitForFocus(first);
      await first.press("Escape");
      await waitForFocus(edit);
      assert.equal(await savedPoint(), points[1].id);
      await edit.click();
      await input.fill("giraltovce");
      await review.click();
      assert.equal(await input.getAttribute("aria-invalid"), "true");
      assert.equal(await savedPoint(), points[1].id);
      await page.reload();
      await edit.waitFor();
      await main.getByText(points[1].label, { exact: true }).waitFor();
      assert.equal(await input.count(), 0);
      await edit.click();
      await input.fill("giraltovce dukel");
      await main.getByRole("button", { name: points[2].label }).tap();
      await waitForFocus(edit);
      assert.equal(await savedPoint(), points[2].id);
      await page.reload();
      await edit.waitFor();
      await shot("selected");
      await review.click();
      await main.getByRole("checkbox").waitFor();
      await main.getByText(points[2].label, { exact: true }).waitFor();
      await page.goBack();
      await edit.waitFor();
      const draft = await page.evaluate(() => {
        const draft = JSON.parse(sessionStorage.getItem("pixea.checkout"));
        const previous = draft.values.point;
        draft.values.point = "unavailable";
        draft.bankRevision = "outdated";
        sessionStorage.setItem("pixea.checkout", JSON.stringify(draft));
        return previous;
      });
      assert.equal(draft, points[2].id);
      await page.reload();
      await main
        .getByText(sk ? /už nie je dostupné/ : /is no longer available/)
        .waitFor();
      await input.fill("kosice 04001");
      await main.getByRole("button", { name: points[3].label }).click();
      assert.equal(
        await main
          .getByText(sk ? /už nie je dostupné/ : /is no longer available/)
          .count(),
        0,
      );
      await edit.click();
      await input.fill("presov");
      await main.locator("input[value=courier]").check();
      assert.equal(await savedPoint(), "");
      await main.locator("input[name=street]").fill("Testovacia 1");
      await main.locator("input[value=collection]").check();
      await main.locator("input[value=zbox]").check();
      await input.waitFor();
      assert.equal(await input.inputValue(), "");
      assert.ok(await main.locator("input[value=transfer]").isChecked());
      await main.locator("input[value=courier]").check();
      assert.equal(
        await main.locator("input[name=city]").inputValue(),
        "Bratislava",
      );
      assert.ok(
        await db
          .prepare("SELECT cart FROM user WHERE id='customer'")
          .first("cart"),
      );
      assert.deepEqual(errors, []);
    },
  );
}

test("admin delivery settings reach checkout and pickup has no COD charge", async (t) => {
  const { db, admin, customer, errors } = await purchase(t, null, {
    pricingTests: true,
    points: [{ id: "123", label: "Test Packeta" }],
  });
  await admin.goto("/sk/nastavenia?section=delivery");
  const form = admin
    .locator("form")
    .filter({ has: admin.locator("textarea[name=locations]") });
  for (const [field, price] of Object.entries({
    packeta: "3.69",
    dpd: "4.92",
    cod: "2.00",
  })) {
    assert.equal(
      await form.locator("[name=" + field + "]").inputValue(),
      price,
    );
  }
  await form.locator("[name=dpd]").fill("5,20");
  await form.locator("textarea").fill("Testovacia 1\nPo dohode");
  await form.getByRole("button").click();
  await form.getByText("Uložené").waitFor();
  const cart = {
    id: crypto.randomUUID(),
    saved: new Date().toISOString(),
    items: [
      {
        id: "prints",
        productId: "sample",
        size: { dimensions: [100, 150] },
        configuration: [],
        files: {
          items: [
            {
              id: "photo",
              name: "Test.jpg",
              s3Key: "test/summer",
              pieces: 2,
              size: 4,
              hasThumbnail: false,
            },
          ],
          pieces: 1,
        },
      },
    ],
  };
  await db
    .prepare("UPDATE user SET cart=? WHERE id='customer'")
    .bind(JSON.stringify(cart))
    .run();
  for (const url of ["/sk/objednavka?bag=1", "/en/order?bag=1"]) {
    await customer.goto(url);
    const main = customer.locator("main");
    const method = (value) => main.locator('input[value="' + value + '"]');
    assert.match(await method("courier").locator("..").innerText(), /5[.,]20/);
    await method("zbox").check();
    await main.locator("select[name=point]").selectOption("123");
    await method("collection").check();
    assert.match(
      await method("collection").locator("..").innerText(),
      /2[.,]00/,
    );
    await method("personal").check();
    assert.equal(await main.locator("select[name=point]").inputValue(), "");
    await main
      .locator("select[name=point]")
      .selectOption({ label: "Po dohode" });
    assert.match(
      await method("collection").locator("..").innerText(),
      /0[.,]00/,
    );
    await method("courier").check();
    await main.locator("input[autocomplete=address-line1]").waitFor();
  }
  assert.deepEqual(errors, []);
});

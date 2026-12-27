import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { encode } from "next-auth/jwt";
import { purchase } from "./purchase.mjs";

for (const locale of ["en", "sk"]) {
  const sk = locale === "sk";
  test(
    locale +
      " archived settings stay private through a new upload and checkout",
    async (t) => {
      const { db, origin, mf, customer, admin, errors } = await purchase(t);
      const id = crypto.randomUUID();
      const receipt = (sk ? "/sk/potvrdenie/" : "/en/receipt/") + id;
      const order = sk ? "/sk/objednavka" : "/en/order";
      const source = {
        id: "archive-only",
        productId: "sample",
        comment: "Past private instructions",
        size: { dimensions: [100, 150] },
        configuration: [],
        files: {
          pieces: 1,
          items: [4, 2].map((pieces, i) => ({
            id: "archive-" + i,
            name: "private-" + i + ".jpg",
            pieces,
            size: 12,
            hasThumbnail: true,
            s3Key: "archive/" + i,
            metadata: { Make: "Private camera" },
          })),
        },
      };
      const email = "customer@example.invalid";
      const snapshot = JSON.stringify({
        locale,
        total: 1450,
        deliveryFee: 250,
        paymentFee: 0,
        checkout: {
          email,
          phone: "+421 900 000 000",
          delivery: "zbox",
          payment: "transfer",
        },
        destination: "Bratislava",
        lines: [
          {
            item: source,
            name: { en: "Photo prints", sk: "Fotografie" },
            options: { en: [], sk: [] },
            quantity: 6,
            perPhoto: true,
            cents: 1200,
          },
        ],
      });
      await db
        .prepare(
          `INSERT INTO "order" (id,userId,reference,status,email,total,snapshot,paid,photoExpires)
      VALUES (?, 'customer', '2600020022','delivered',?,1450,?,1,1)`,
        )
        .bind(id, email, snapshot)
        .run();
      const own = {
        id: crypto.randomUUID(),
        saved: new Date().toISOString(),
        items: [
          {
            id: "current",
            productId: "sample",
            files: { pieces: 1, items: [{ id: "own", name: "own.jpg" }] },
          },
        ],
      };
      const other = {
        ...own,
        id: crypto.randomUUID(),
        items: [
          { id: "current", productId: "sample", comment: "Existing item" },
        ],
      };
      const store = (account, cart) =>
        db
          .prepare("UPDATE user SET cart=? WHERE id=?")
          .bind(JSON.stringify(cart), account)
          .run();
      const read = async (account) =>
        JSON.parse(
          await db
            .prepare("SELECT cart FROM user WHERE id=?")
            .bind(account)
            .first("cart"),
        );
      await store("customer", own);
      await store("admin", other);
      await customer.setViewportSize({ width: sk ? 390 : 1280, height: 900 });
      await customer.goto(receipt);
      const panel = customer.locator("#reorder");
      const action = (name) => panel.getByRole("button", { name, exact: true });
      const again = action(
        sk ? "Objednať s novými fotografiami" : "Reorder with new photos",
      );
      const stop = action(sk ? "Ukončiť zdieľanie" : "Stop sharing");
      const back = action(sk ? "Použiť môj košík" : "Use my cart");
      const shot = async (name) => {
        await customer.evaluate(() => document.fonts.ready);
        assert.ok(
          await customer.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth + 1,
          ),
        );
        if (process.env.REORDER_SHOTS)
          await panel.screenshot({
            path:
              process.env.REORDER_SHOTS + "/" + locale + "-" + name + ".png",
            animations: "disabled",
          });
      };
      await again.waitFor();
      const { AUTH_SECRET } = await mf.getBindings();
      const join = async (account, cart, device) => {
        const share = {
          id: crypto.randomUUID(),
          item: cart.items[0]?.id ?? "new",
          device: crypto.randomUUID(),
          expires: Date.now() + 600000,
        };
        await store(account, { ...cart, share });
        const access = await encode({
          secret: AUTH_SECRET,
          salt: "pixea:cart:access",
          maxAge: 600,
          token: { source: "user", account, cart: cart.id, id: share.device },
        });
        await device
          .context()
          .addCookies([{ url: origin, name: "pixea-cart", value: access }]);
        return share;
      };
      const first = await join("customer", own, admin);
      const stranger = await (await admin.request.get(receipt)).text();
      assert.doesNotMatch(stranger, /private-0.jpg|archive-only|id="reorder"/);
      await again.click();
      await stop.waitFor();
      assert.deepEqual(await read("customer"), { ...own, share: first });
      await shot("owner");
      const replacement = await join("customer", own, admin);
      const click = async (button) => {
        const updated = customer.waitForResponse(
          (r) => r.request().method() === "POST" && r.url().includes(id),
        );
        await button.click();
        await updated;
      };
      await click(stop);
      assert.deepEqual(await read("customer"), { ...own, share: replacement });
      await customer.reload();
      await stop.click();
      await again.waitFor();
      assert.equal((await admin.request.get("/api/phone")).status(), 410);
      assert.deepEqual((await read("customer")).items, own.items);
      const borrowed = await join("admin", other, customer);
      await again.click();
      await back.waitFor();
      assert.deepEqual(await read("admin"), { ...other, share: borrowed });
      await shot("joined");
      await back.click();
      await again.waitFor();
      assert.deepEqual((await read("admin")).items, other.items);
      assert.deepEqual((await read("customer")).items, own.items);
      await shot("private");
      for (const grant of ["0", "revoked"]) {
        if (grant === "revoked") {
          await join("admin", other, customer);
          await store("admin", other);
        } else {
          await customer
            .context()
            .addCookies([{ url: origin, name: "pixea-cart", value: grant }]);
        }
        assert.equal(
          (await customer.request.get("/api/phone?item=current")).status(),
          410,
        );
        await again.click();
        await back.waitFor();
        await back.click();
        await again.waitFor();
        assert.deepEqual((await read("customer")).items, own.items);
        assert.deepEqual((await read("admin")).items, other.items);
      }
      await store("customer", { ...own, items: [] });
      await db
        .prepare(
          `UPDATE product SET pricing='{"formula":"files.totalPieces * 3"}'`,
        )
        .run();
      await again.click();
      await customer.waitForURL(origin + order);
      const copy = await read("customer");
      assert.equal(copy.items.length, 1);
      assert.deepEqual(copy.items[0].replacementCopies, [4, 2]);
      assert.deepEqual(copy.items[0].size, source.size);
      assert.deepEqual(copy.items[0].files.items, []);
      assert.doesNotMatch(JSON.stringify(copy), /archive|private|Private/);
      const main = customer.locator("main");
      await main.locator("input[type=file]").setInputFiles(
        ["family.jpg", "products/custom.jpg"].map((path, i) => ({
          name: "replacement-" + i + ".jpg",
          mimeType: "image/jpeg",
          buffer: readFileSync("public/" + path),
        })),
      );
      await main
        .getByText(sk ? "6 výtlačkov" : "6 prints", { exact: true })
        .waitFor();
      const second = crypto.randomUUID();
      await db
        .prepare(
          "INSERT INTO session(sessionToken,userId,expires) VALUES(?,?,?)",
        )
        .bind(second, "customer", Date.now() + 300000)
        .run();
      const sameAccount = await customer
        .context()
        .browser()
        .newPage({
          baseURL: origin,
          viewport: { width: sk ? 1280 : 390, height: 900 },
        });
      await sameAccount
        .context()
        .addCookies([
          { url: origin, name: "authjs.session-token", value: second },
        ]);
      await sameAccount.route("**/*", (route) =>
        new URL(route.request().url()).origin === origin
          ? route.continue()
          : route.abort(),
      );
      await sameAccount.goto(order);
      await sameAccount
        .getByText(sk ? "6 výtlačkov" : "6 prints", { exact: true })
        .waitFor();
      await sameAccount.close();
      await main
        .getByRole("button", {
          name: sk ? "Pokračovať" : "Continue",
          exact: true,
          disabled: false,
        })
        .click();
      await main.locator("input[value=zbox]").check();
      await main.locator("select[name=point]").selectOption("Z001");
      await main
        .getByRole("button", {
          name: sk ? "Skontrolovať objednávku" : "Review order",
        })
        .click();
      await main.locator("input[name=terms]").check();
      await main
        .getByRole("button", {
          name: sk
            ? "Objednať s povinnosťou platby"
            : "Order with obligation to pay",
        })
        .click();
      await customer.waitForURL(sk ? "**/sk/potvrdenie/*" : "**/en/receipt/*");
      const accepted = await db
        .prepare('SELECT total,snapshot FROM "order" WHERE id!=?')
        .bind(id)
        .first();
      assert.equal(accepted.total, 2050);
      const [line] = JSON.parse(accepted.snapshot).lines;
      assert.equal(line.cents, 1800);
      assert.deepEqual(
        line.item.files.items.map((f) => [f.name, f.pieces]),
        [
          ["replacement-0.jpg", 4],
          ["replacement-1.jpg", 2],
        ],
      );
      assert.equal(
        await db
          .prepare('SELECT snapshot FROM "order" WHERE id=?')
          .bind(id)
          .first("snapshot"),
        snapshot,
      );
      assert.deepEqual((await read("admin")).items, other.items);
      assert.deepEqual(errors, []);
    },
  );
}

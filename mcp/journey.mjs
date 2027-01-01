// Optional cross-surface check after the Worker build and browser setup.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { drizzle } from "drizzle-orm/d1";
import { startShop } from "../browser/local.mjs";
import * as schema from "../src/db/schema.ts";
import { sampleGrant } from "./sample.mjs";
import { professionalsServer } from "./servers.mjs";

const { chromium } = createRequire(
  new URL("../browser/package.json", import.meta.url),
)("playwright");

test("a gallery created and renamed on the web updates a connected Professionals client", async (t) => {
  const shop = await startShop();
  t.after(shop.close);
  const db = drizzle(shop.db, { schema });
  const id = "professionals";
  const sessionToken = crypto.randomUUID();
  await db
    .insert(schema.users)
    .values({
      id,
      email: "studio@example.invalid",
      roles: ["customer", "photographer"],
      emailVerified: new Date(),
    });
  await db.insert(schema.photographers).values({ userId: id });
  await db.insert(schema.sessions).values({
    sessionToken,
    userId: id,
    expires: new Date(Date.now() + 300000),
  });

  const grant = sampleGrant("professionals", id);
  const server = professionalsServer({ db, connection: async () => grant });
  const client = new Client({ name: "local-journey", version: "1" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(b);
  await client.connect(a);
  t.after(async () => {
    await client.close();
    await server.close();
  });
  const list = async () =>
    (
      await client.callTool({
        name: "list_galleries",
        arguments: { locale: "en" },
      })
    ).structuredContent.galleries;
  assert.deepEqual(await list(), []);

  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ baseURL: shop.origin });
  page.setDefaultTimeout(15000);
  await page.route("**/*", (route) =>
    new URL(route.request().url()).origin === shop.origin
      ? route.continue()
      : route.abort(),
  );
  await page
    .context()
    .addCookies([
      { name: "authjs.session-token", value: sessionToken, url: shop.origin },
    ]);
  await page.goto("/en/gallery/manage");
  await page.locator("main input[name=title]").fill("Tatras");
  await page.getByRole("button", { name: "Create gallery" }).click();
  await page.waitForURL(/\/en\/gallery\/manage\/[^/]+$/);
  const gallery = {
    id: new URL(page.url()).pathname.split("/").pop(),
    title: "Tatras",
    status: "private",
    deadline: null,
  };
  assert.deepEqual(await list(), [gallery]);

  await page.getByText("Rename", { exact: true }).click();
  await page.locator("main input[name=title]").fill("Winter in the Tatras");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("heading", { name: "Winter in the Tatras" }).waitFor();
  assert.deepEqual(await list(), [
    { ...gallery, title: "Winter in the Tatras" },
  ]);
  assert.equal(shop.mail.length, 0);
});

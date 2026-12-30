import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

for (const [audience, identity, name, args, key] of [
  ["customer", "pixea-customer", "list_products", { locale: "sk" }, "products"],
  [
    "professionals",
    "pixea-professionals",
    "list_galleries",
    { locale: "en" },
    "galleries",
  ],
  ["staff", "pixea-staff", "pending_orders", {}, "orders"],
]) {
  test("stdio demo connects to " + identity, async (t) => {
    const client = new Client({ name: "smoke-test", version: "1" });
    t.after(() => client.close());
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [fileURLToPath(new URL("./demo.mjs", import.meta.url)), audience],
      }),
    );
    assert.equal(client.getServerVersion().name, identity);
    if (audience === "professionals") {
      assert.equal(client.getServerVersion().title, "Pixea Professionals");
    }
    const response = await client.callTool({ name, arguments: args });
    assert.ok(response.structuredContent[key].length);
  });
}

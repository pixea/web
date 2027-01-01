import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

for (const [audience, title, name, args, key] of [
  ["customer", "Pixea Customer", "list_products", { locale: "sk" }, "products"],
  ["studio", "Pixea Studio", "list_galleries", { locale: "en" }, "galleries"],
  ["admin", "Pixea Admin", "pending_orders", {}, "orders"],
]) {
  test("stdio demo connects to " + title + " via " + audience, async (t) => {
    const client = new Client({ name: "smoke-test", version: "1" });
    t.after(() => client.close());
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [fileURLToPath(new URL("./demo.mjs", import.meta.url)), audience],
      }),
    );
    assert.equal(client.getServerVersion().name, "pixea-" + audience);
    assert.equal(client.getServerVersion().title, title);
    const response = await client.callTool({ name, arguments: args });
    assert.ok(response.structuredContent[key].length);
  });
}

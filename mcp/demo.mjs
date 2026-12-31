// Local, synthetic data only. No account or network credentials.
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  customerServer,
  professionalsServer,
  staffServer,
} from "./servers.mjs";
import { sampleShop, sampleGrant } from "./sample.mjs";

const audience = process.argv[2];
const servers = {
  customer: customerServer,
  professionals: professionalsServer,
  staff: staffServer,
};
if (!Object.hasOwn(servers, audience)) {
  console.error("Usage: node mcp/demo.mjs customer|professionals|staff");
  process.exit(1);
}
const { db, close } = await sampleShop();
try {
  const grant = sampleGrant(audience);
  const server = servers[audience]({
    db,
    connection: async () => grant,
    loadShipping: () => undefined,
  });
  const done = new Promise((resolve) => {
    process.stdin.once("end", resolve);
    process.once("SIGTERM", resolve);
    process.once("SIGINT", resolve);
  });
  await server.connect(new StdioServerTransport());
  await done;
  await server.close();
} finally {
  await close();
}

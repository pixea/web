import { getCloudflareContext } from "@opennextjs/cloudflare";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "./schema";

// Resolve bindings inside the request, including in the Auth.js adapter.
export default function getDb() {
  return drizzle(getCloudflareContext().env.DB, { schema });
}

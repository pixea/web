import { defineConfig } from "drizzle-kit";

// Keep the historical Postgres migrations separate from the fresh D1 schema.
export default defineConfig({
  out: "./drizzle/d1",
  schema: "./src/db/schema.ts",
  dialect: "sqlite",
});

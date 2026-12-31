// The root Wrangler file is for local work. Its bindings must never be
// published to the shared Worker by a bare wrangler deploy or preview.
import { baseConfig, runWrangler } from "./targets.mjs";

if (process.argv[2] === "--check") {
  const { build, ...local } = baseConfig();
  runWrangler(
    { ...local, main: "retention/worker.mjs" },
    true,
    undefined,
    true,
  );
} else if (!["dev", "types"].includes(process.env.WRANGLER_COMMAND)) {
  throw new Error("Use npm run cf:branch or the reviewed main deployment.");
}

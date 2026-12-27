import { mkdirSync } from "node:fs";
import targets from "../infra/cloudflare.json" with { type: "json" };
import { execFileSync } from "node:child_process";
import { trustedPreviewName } from "../scripts/preview.mjs";
import { scenario } from "./scenario.mjs";
import { runPreview } from "./cloudflare.mjs";
const [mode, suite = "smoke", branch, commit, ...extra] = process.argv.slice(2);
if (
  !["smoke", "upload", "batch", "order", "roles"].includes(suite) ||
  extra.length
)
  throw Error("Expected smoke, upload, batch, order or roles");
if (mode === "local") {
  if (branch || commit || suite === "roles" || suite === "order")
    throw Error("Use local smoke, upload or batch");
  const { chromium } = await import("playwright");
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  const context = await browser.newContext();
  const page = await context.newPage();
  try {
    await context.tracing.start({ screenshots: true, snapshots: true });
    const result = await scenario(
      { page, browser, context },
      { origin: "http://localhost:8787", suite },
    );
    console.log(result);
    if (!result.ok) {
      process.exitCode = 1;
      mkdirSync(".wrangler/browser", { recursive: true });
      await page.screenshot({ path: ".wrangler/browser/failure.png" });
      await context.tracing.stop({ path: ".wrangler/browser/trace.zip" });
    }
  } finally {
    await browser.close();
  }
} else {
  const git = (...args) =>
    execFileSync("git", args, { encoding: "utf8" }).trim();
  const target = branch ?? git("branch", "--show-current");
  if (
    Boolean(branch) !== Boolean(commit) ||
    /^(refs|dependabot|renovate)\//i.test(target)
  )
    throw Error("Supply a trusted repository branch and its full SHA together");
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  if (!/^[a-f0-9]{32}$/.test(accountId))
    throw Error("Set CLOUDFLARE_ACCOUNT_ID");
  const args = {
    accountId,
    dbFingerprint: targets.preview.databaseFingerprint,
    name: trustedPreviewName(target),
    sha: commit ?? git("rev-parse", "HEAD"),
    suite,
    screenshot: process.env.PIXEA_SCREENSHOT === "1",
  };
  if (!/^[a-f0-9]{40}$/.test(args.sha)) throw Error("Expected a commit SHA");
  if (mode === "connector") {
    console.log(
      "async () => (" +
        runPreview.toString() +
        ")(opts=>cloudflare.request(opts)," +
        scenario.toString() +
        "," +
        JSON.stringify(args) +
        ")",
    );
  } else if (mode === "remote") {
    const token = process.env.CLOUDFLARE_API_TOKEN;
    if (!token)
      throw Error("Use connector mode or set a scoped operator token");
    const result = await runPreview(
      async ({ path, method, query, body }) => {
        const url = new URL("https://api.cloudflare.com/client/v4" + path);
        url.search = new URLSearchParams(query);
        const response = await fetch(url, {
          method,
          headers: {
            Authorization: "Bearer " + token,
            "Content-Type": "application/json",
          },
          redirect: "error",
          body: JSON.stringify(body),
        });
        return response.json();
      },
      scenario,
      args,
    );
    console.log(result);
    if (!result.ok) process.exitCode = 1;
  } else throw Error("Use local, connector or remote");
}

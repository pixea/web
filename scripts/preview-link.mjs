import { execFileSync } from "node:child_process";
import { previewName } from "./preview.mjs";

export function withPreview(branch, body = "") {
  if (/^(refs\/|dependabot\/|renovate\/|(?:main|master|prod|production|HEAD)$)/i.test(branch))
    return body;

  const host = previewName(branch) + ".pixea.sk";
  const url = "https://" + host + "/";
  if (body.includes(url)) return body;

  const line = `**Preview** · [${host}](${url})`;
  return body ? line + "\n\n" + body : line;
}

if (import.meta.main) {
  const endpoint = `repos/pixea/web/pulls/${process.env.PR_NUMBER}`;
  // Read the latest description even if another event was queued during checkout.
  const pr = JSON.parse(execFileSync("gh", ["api", endpoint]));
  if (pr.state === "open" && pr.head.repo?.full_name === "pixea/web") {
    const current = pr.body ?? "";
    const body = withPreview(pr.head.ref, current);
    if (body !== current) {
      execFileSync("gh", ["api", endpoint, "-X", "PATCH", "--input", "-", "--silent"], {
        input: JSON.stringify({ body }),
      });
    }
  }
}

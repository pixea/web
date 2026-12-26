import { pathToFileURL } from "node:url";

export function reportQuery(source = "dev", days = 7) {
  if (
    !["dev", "checks", "branch", "shop"].includes(source) ||
    !Number.isInteger(days) ||
    days < 1 ||
    days > 90
  )
    throw Error("Choose dev, checks, branch or shop and 1–90 days.");
  const dataset =
    source === "shop" ? "pixea_orders_production" : "pixea_orders_preview";
  return `SELECT blob2 AS locale, blob3 AS model, blob4 AS effort, blob5 AS batch,
  blob6 AS stage, blob7 AS outcome, count() AS samples, sum(_sample_interval) AS events,
  quantileExactWeighted(0.5)(double1, _sample_interval) AS median_ms,
  quantileExactWeighted(0.95)(double1, _sample_interval) AS p95_ms
FROM ${dataset}
WHERE timestamp >= NOW() - INTERVAL '${days}' DAY AND blob1 = '${source}'
GROUP BY blob2, blob3, blob4, blob5, blob6, blob7
ORDER BY locale, model, effort, batch, stage, outcome
FORMAT JSON`;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const [, , source, days = "7", mode = "--sql"] = process.argv;
  const sql = reportQuery(source, Number(days));
  if (mode === "--sql") {
    console.log(sql);
  } else if (mode === "--read") {
    const { CLOUDFLARE_API_TOKEN: token, CLOUDFLARE_ACCOUNT_ID: id } =
      process.env;
    if (!token || !/^[a-f0-9]{32}$/.test(id ?? ""))
      throw Error("Set a Cloudflare account ID and Analytics read token.");
    const reply = await fetch(
      "https://api.cloudflare.com/client/v4/accounts/" +
        id +
        "/analytics_engine/sql",
      {
        method: "POST",
        headers: {
          authorization: "Bearer " + token,
          "content-type": "text/plain",
        },
        body: sql,
        redirect: "error",
      },
    );
    if (!reply.ok) throw Error("Analytics query failed (" + reply.status + ")");
    const { data } = await reply.json();
    if (!data.length) console.log("No samples in this period.");
    else
      console.table(
        data.map(({ median_ms, p95_ms, ...row }) => ({
          ...row,
          median_ms: median_ms < 0 ? null : median_ms,
          p95_ms: p95_ms < 0 ? null : p95_ms,
        })),
      );
  } else throw Error("Use --sql or --read.");
}

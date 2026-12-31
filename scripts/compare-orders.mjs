import { payload, readResult } from "../src/shop/instructions/interpret.ts";
import { prepareOrder } from "../src/shop/instructions/plan.ts";
import { scope } from "../src/shop/request.ts";

const cases = [
  ["Two matte 10 × 15 cm prints", "Dve matné fotky 10 × 15 cm", 1, "direct", 2],
  [
    "Actually, make that one matte print.",
    "Nie dve, iba jednu matnú.",
    1,
    "direct",
    1,
  ],
  ["Two copies", "Dve kópie", 3, "quantity"],
  ["Two sets, matte", "Daj mi z každej po dve matné", 3, "direct", 6],
  [
    "One each, two of every horizontal photo",
    "Z každej jednu, tie na šírku dvakrát",
    80,
    "direct",
    130,
  ],
  [
    "One matte print of each, skip the last photo",
    "Z každej jednu matnú, poslednú vynechajte",
    80,
    "direct",
    79,
  ],
  [
    "Files 1 to 3 matte twice, file 5 glossy",
    "Súbory 1 až 3 matné dvakrát, súbor 5 lesklý",
    6,
    "direct",
    7,
    2,
  ],
  ["A small gift under €10", "Niečo pre mamu do kuchyne do 10 €", 1, "idea"],
];
const product = {
  id: "prints",
  name: { sk: "Fotografia", en: "Photo print" },
  files: { piecePerFile: true },
  status: "active",
  size: { options: [{ dimensions: [100, 150] }] },
  pricing: { formula: "files.totalPieces * 2" },
  configuration: [
    {
      type: "radio-card",
      id: "finish",
      name: { sk: "Povrch", en: "Finish" },
      required: true,
      default: "matte",
      options: [
        { id: "matte", name: { sk: "Matný", en: "Matte" }, price: {} },
        { id: "gloss", name: { sk: "Lesklý", en: "Glossy" }, price: {} },
      ],
    },
  ],
};
const live = process.argv[2] === "--live";
const key = process.env.OPENAI_API_KEY;
const variants = live
  ? JSON.parse(process.env.PIXEA_ORDER_BENCHMARK ?? "[]")
  : [{ model: "offline", effort: "low" }];
if (
  live &&
  (!key ||
    !variants.length ||
    variants.some(
      (v) =>
        !v.model ||
        !["low", "none"].includes(v.effort) ||
        ![v.input, v.output, v.cached].every(
          (n) => Number.isFinite(n) && n >= 0,
        ),
    ))
)
  throw Error("Supply a project key, model IDs, efforts and token prices.");
const results = new Map();
for (const variant of variants) {
  const { model, effort } = variant;
  for (const locale of ["sk", "en"]) {
    for (const [en, sk, count, kind, quantity, parts = 1] of cases) {
      const item = {
        id: "test",
        productId: product.id,
        files: {
          items: Array.from({ length: count }, (_, i) => ({
            id: String(i),
            metadata: {
              width: i < 50 ? 1800 : 1200,
              height: i < 50 ? 1200 : 1800,
            },
          })),
        },
      };
      const source = scope({ id: "cart", saved: "", items: [item] }, item.id);
      const request = payload(
        model,
        locale,
        locale === "sk" ? sk : en,
        source,
        [product],
        effort,
      );
      if (!live) continue;
      const start = performance.now();
      const response = await fetch("https://api.openai.com/v1/responses", {
        method: "POST",
        headers: {
          authorization: "Bearer " + key,
          "content-type": "application/json",
        },
        body: JSON.stringify(request),
        signal: AbortSignal.timeout(30000),
      });
      if (!response.ok) throw Error("Stopped on HTTP " + response.status);
      const body = await response.json();
      const ms = Math.round(performance.now() - start);
      const result = readResult(body);
      const plan = result?.choices[0];
      const order = plan && prepareOrder([product], source, plan);
      const total = order?.lines.reduce((n, l) => n + l.quote.quantity, 0);
      const correct =
        result?.kind === kind &&
        (!quantity ||
          (total === quantity &&
            order.lines.length === parts &&
            order.lines[0].quote.item.configuration[0].value === "matte")) &&
        (kind !== "idea" || (plan?.budget === 1000 && order?.cents <= 1000));
      const usage = body.usage;
      const cached = usage.input_tokens_details?.cached_tokens ?? 0;
      const cost =
        ((usage.input_tokens - cached) * variant.input +
          cached * variant.cached +
          usage.output_tokens * variant.output) /
        1e6;
      const group = JSON.stringify({ model, effort, locale, count });
      const rows = results.get(group) ?? [];
      rows.push({ ms, correct, cost });
      results.set(group, rows);
    }
  }
}
if (!live)
  console.log(
    "Prepared " + cases.length * 2 + " synthetic requests. No API calls made.",
  );
for (const [group, rows] of results) {
  const times = rows.map((r) => r.ms).sort((a, b) => a - b);
  const percentile = (ratio) => times[Math.ceil(times.length * ratio) - 1];
  console.log(
    JSON.stringify({
      ...JSON.parse(group),
      samples: rows.length,
      correct: rows.filter((r) => r.correct).length,
      medianMs: percentile(0.5),
      p95Ms: percentile(0.95),
      usd: rows.reduce((sum, r) => sum + r.cost, 0),
    }),
  );
}

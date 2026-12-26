import { defaultOrderModel } from "../src/shop/instructions/model.ts";

const response = await fetch("https://developers.openai.com/api/docs/models/", {
  signal: AbortSignal.timeout(15000),
});
if (!response.ok) throw Error("Model catalog returned " + response.status);
const matches = Array.from(
  (await response.text()).matchAll(
    /data-catalogue-slot="cost">\s*<a [^>]*href="\/api\/docs\/models\/([a-z0-9.-]+)"/g,
  ),
);
if (matches.length !== 1)
  throw Error("Check the cost recommendation on OpenAI’s model page.");
const recommended = matches[0][1];
if (recommended !== defaultOrderModel)
  throw Error(
    `OpenAI recommends ${recommended}. Compare it with ${defaultOrderModel} on the print order cases before switching.`,
  );
console.log("Current cost recommendation matches Pixea’s default", recommended);

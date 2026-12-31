import { word } from "@/shop/settings/fields";
import { EncryptJWT, jwtDecrypt } from "jose";
import { db, hash, random, sign, type Grant } from "./oauth";
import { cleaned, Problem, required, type Context, type Tool } from "./tools";
import { outcome, uncertain, type Outcome } from "./outcome";
import { receipt, confirmed, type Receipt } from "./recovery";

const key = () => Buffer.from(sign("review encryption"), "base64url");
const seal = (value: unknown, ticket: string, ttl = "15m") =>
  new EncryptJWT({ value })
    .setProtectedHeader({ alg: "dir", enc: "A256GCM" })
    .setAudience(ticket)
    .setExpirationTime(ttl)
    .encrypt(key());
async function open(data: string, ticket: string) {
  return (await jwtDecrypt(data, key(), { audience: ticket })).payload.value;
}
type Review = {
  id: string;
  tool: string;
  grantId: string;
  state: string;
  payload: string | null;
  result: string | null;
  expires: number;
};
const grace = 120000;
const receiptLifetime = 3600000;
const read = async (id: string, grant: Grant) =>
  required(
    await db()
      .prepare("SELECT * FROM mcpReview WHERE id=? AND grantId=? AND expires>?")
      .bind(id, grant.id, Date.now())
      .first<Review>(),
  );

async function finish(r: Review, state: string, result: unknown) {
  // A late worker must never overwrite a recorded outcome or a revocation.
  const stored = await seal(result, r.id, "65m");
  const write = await db()
    .prepare(
      "UPDATE mcpReview SET state=?,result=?,payload=NULL WHERE id=? AND grantId=? AND state IN ('processing','needs_verification') AND expires>?",
    )
    .bind(state, stored, r.id, r.grantId, Date.now())
    .run();
  if (!write.meta.changes)
    throw new Problem("Review expired or already resolved.");
  return { tool: r.tool, state, result };
}
async function inspect(r: Review, grant: Grant) {
  if (!r.payload)
    throw new Problem("Check the original record in Pixea before retrying.");
  const record = (await open(r.payload, "receipt:" + r.id)) as Receipt;
  const proof = await confirmed(r.tool, record, grant);
  const recent =
    r.state === "processing" && Date.now() - record.started < grace;
  return { proof, recent, record };
}

export async function reviewStatus(id: string, grant: Grant) {
  const r = await read(id, grant);
  if (r.state === "processing" || r.state === "needs_verification") {
    const { proof, recent } = await inspect(r, grant);
    if (proof) return { tool: r.tool, ...proof, recovered: true };
    if (!recent)
      return {
        tool: r.tool,
        ...uncertain(),
        verifyAt: grant.origin + "/api/connections?verify=" + id,
      };
  }
  return {
    tool: r.tool,
    state: r.state,
    result: r.result ? await open(r.result, id) : undefined,
  };
}

// Separate decisions and URL from approval. Neither option reruns the tool.
export async function verifyReview(
  id: string,
  grant: Grant,
  decision?: string,
) {
  const r = await read(id, grant);
  if (!["processing", "needs_verification"].includes(r.state))
    throw new Problem("Review already resolved.");
  const { proof, recent, record } = await inspect(r, grant);
  if (proof) return { tool: r.tool, ...proof, recovered: true };
  if (recent)
    throw new Problem("Still processing. Check review_status again shortly.");
  if (!decision)
    return {
      name: r.tool,
      review: record.review,
      requested: new Date(record.started).toISOString(),
    };
  if (decision !== "verified" && decision !== "absent")
    throw new Problem("Invalid verification.");
  return finish(
    r,
    decision === "verified" ? "verified_applied" : "verified_absent",
    { verifiedByUser: true, applied: decision === "verified" },
  );
}

export async function prepare(tool: Tool, input: unknown, c: Context) {
  const args = tool.schema.parse(input);
  const review = cleaned(tool.review ? await tool.review(args, c) : args);
  const id = random();
  const data = await seal({ args, review, locale: c.locale }, id);
  if (data.length > 80000)
    throw new Problem("Review is too large. Split this request.");
  const now = Date.now();
  const d = db();
  await d.batch([
    d.prepare("DELETE FROM mcpReview WHERE expires<?").bind(now),
    d
      .prepare(
        "INSERT INTO mcpReview(id,grantId,tool,payload,expires,state) VALUES(?,?,?,?,?,'waiting')",
      )
      .bind(id, c.grant.id, tool.name, data, now + 600000),
  ]);
  return {
    state: "waiting",
    review,
    reviewId: id,
    approveAt: c.origin + "/api/connections?review=" + id,
    instruction:
      "Ask the user to review in Pixea within ten minutes. Nothing has changed. Check review_status afterward.",
  };
}

export async function resolveReview(
  id: string,
  grant: Grant,
  tools: Tool[],
  decision?: string,
  confirmation?: string,
  logo?: FormDataEntryValue | null,
) {
  const r = await read(id, grant);
  if (r.state !== "waiting" || !r.payload)
    throw new Problem("Review expired or already used.");
  const tool = required(
    tools.find((t) => t.mode === "review" && t.name === r.tool),
  );
  const { args, review, locale } = (await open(r.payload, id)) as {
    args: unknown;
    review: unknown;
    locale: "en" | "sk";
  };
  if (!decision)
    return { name: tool.name, description: tool.description, review };
  const yes = decision === "approve";
  if (
    yes &&
    tool.name === "save_shop_details" &&
    confirmation?.trim().toLowerCase() !== word
  )
    throw new Problem("Type the confirmation word in Pixea before saving.");
  const pickLogo =
    tool.name === "save_studio" && (args as { pickLogo?: boolean }).pickLogo;
  if (
    yes &&
    pickLogo &&
    (!(logo instanceof File) ||
      !logo.size ||
      logo.size > 500000 ||
      !["image/png", "image/jpeg"].includes(logo.type))
  )
    throw new Problem("Choose a PNG or JPEG logo up to 500 kB.");
  const record = receipt(args, review);
  const sealed = yes ? await seal(record, "receipt:" + id, "65m") : null;
  const now = Date.now();
  // Extend only status lookup. The ten-minute, one-use approval deadline
  // is checked in the same statement that consumes the original arguments.
  const claimed = await db()
    .prepare(
      "UPDATE mcpReview SET payload=?,state=?,expires=? WHERE id=? AND grantId=? AND state='waiting' AND expires>? AND EXISTS (SELECT 1 FROM mcpGrant WHERE id=? AND expires>?)",
    )
    .bind(
      sealed,
      yes ? "processing" : "declined",
      yes ? Math.min(now + receiptLifetime, grant.expires) : r.expires,
      id,
      grant.id,
      now,
      grant.id,
      now,
    )
    .run();
  if (!claimed.meta.changes)
    throw new Problem("Review expired or already used.");
  if (!yes) return { state: "declined" };
  const ctx = {
    origin: grant.origin,
    userId: grant.principal.slice(2),
    grant,
    locale,
    operationId: record.operationId,
    confirmation,
    logo: pickLogo && logo instanceof File ? logo : undefined,
  };
  let privatePhone: string | undefined;
  let result: Outcome;
  let started = false;
  try {
    if (
      tool.review &&
      hash(JSON.stringify(cleaned(await tool.review(args, ctx)))) !==
        hash(JSON.stringify(review))
    )
      throw new Problem("Details changed. Request a new review.");
    started = true;
    const response = await tool.run(args, ctx);
    if (
      tool.name === "pair_phone" &&
      response &&
      typeof response === "object" &&
      "privatePhone" in response &&
      typeof response.privatePhone === "string"
    )
      privatePhone = response.privatePhone;
    result = outcome(cleaned(response));
  } catch (e) {
    result = started
      ? uncertain()
      : {
          state: "failed",
          result: {
            error: "review_failed",
            message:
              e instanceof Problem
                ? e.message
                : "Cannot validate this review. Check the latest record.",
          },
        };
  }
  if (result.state === "needs_verification") {
    await db()
      .prepare(
        "UPDATE mcpReview SET state='needs_verification' WHERE id=? AND grantId=? AND state='processing'",
      )
      .bind(id, grant.id)
      .run();
    return reviewStatus(id, grant);
  }
  try {
    return { ...(await finish(r, result.state, result.result)), privatePhone };
  } catch {
    // The effect may already be committed. Only inspect the receipt.
    return reviewStatus(id, grant);
  }
}

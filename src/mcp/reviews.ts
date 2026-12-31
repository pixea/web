import { getURLFromRedirectError } from "next/dist/client/components/redirect";
import { isRedirectError } from "next/dist/client/components/redirect-error";
import { EncryptJWT, jwtDecrypt } from "jose";
import { db, hash, random, sign, type Grant } from "./oauth";
import { cleaned, Problem, required, type Context, type Tool } from "./tools";

const key = () => Buffer.from(sign("review encryption"), "base64url");
const seal = (value: unknown, ticket: string) =>
  new EncryptJWT({ value })
    .setProtectedHeader({ alg: "dir", enc: "A256GCM" })
    .setAudience(ticket)
    .setExpirationTime("15m")
    .encrypt(key());
async function open(data: string, ticket: string) {
  return (await jwtDecrypt(data, key(), { audience: ticket })).payload.value;
}
type Review = {
  id: string;
  tool: string;
  grantId: string;
  state: string;
  payload: string;
  result: string;
  expires: number;
};
export async function reviewStatus(id: string, grant: Grant) {
  const r = required(
    await db()
      .prepare("SELECT * FROM mcpReview WHERE id=? AND grantId=? AND expires>?")
      .bind(id, grant.id, Date.now())
      .first<Review>(),
  );
  return {
    tool: r.tool,
    state: r.state,
    result: r.result ? await open(r.result, id) : undefined,
  };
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
) {
  const d = db();
  const r = required(
    await d
      .prepare(
        "SELECT * FROM mcpReview WHERE id=? AND grantId=? AND expires>? AND state='waiting'",
      )
      .bind(id, grant.id, Date.now())
      .first<Review>(),
  );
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
  const claimed = await d
    .prepare(
      "UPDATE mcpReview SET payload=NULL,state=? WHERE id=? AND state='waiting' AND expires>? AND EXISTS (SELECT 1 FROM mcpGrant WHERE id=? AND expires>?)",
    )
    .bind(yes ? "processing" : "declined", id, Date.now(), grant.id, Date.now())
    .run();
  if (!claimed.meta.changes)
    throw new Problem("Review expired or already used.");
  if (!yes) return { state: "declined" };
  const ctx = {
    origin: grant.origin,
    userId: grant.principal.slice(2),
    grant,
    locale,
  };
  let privatePhone: string | undefined;
  let result: unknown,
    state = "completed";
  try {
    if (
      tool.review &&
      hash(JSON.stringify(cleaned(await tool.review(args, ctx)))) !==
        hash(JSON.stringify(review))
    )
      throw new Problem("Details changed. Request a new review.");
    try {
      const response = await tool.run(args, ctx);
      if (
        tool.name === "pair_phone" &&
        response &&
        typeof response === "object" &&
        "privatePhone" in response &&
        typeof response.privatePhone === "string"
      )
        privatePhone = response.privatePhone;
      result = cleaned(response);
    } catch (error) {
      if (!isRedirectError(error)) throw error;
      const path = getURLFromRedirectError(error);
      if (!path?.startsWith("/") || path.startsWith("//")) throw error;
      result = {
        url: grant.origin + path,
        id: path.split("?")[0].split("/").at(-1),
      };
    }
    if (
      result === false ||
      result === null ||
      [
        "invalid",
        "forbidden",
        "failed",
        "changed",
        "stale",
        "error",
        "private",
        "taken",
        "logo",
        "retry",
      ].includes(String(result)) ||
      (typeof result === "object" &&
        result &&
        ("error" in result ||
          ("result" in result && result.result === "error") ||
          ("sent" in result && result.sent === false)))
    )
      state = "rejected";
  } catch (e) {
    state = "failed";
    result =
      e instanceof Problem ? e.message : "Check the record before retrying.";
  }
  await d
    .prepare("UPDATE mcpReview SET state=?,result=? WHERE id=?")
    .bind(state, await seal(result, id), id)
    .run();
  return { state, result, privatePhone };
}

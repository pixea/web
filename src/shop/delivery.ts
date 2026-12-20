import { z } from "zod";
import { methods } from "./model";
import db from "@/db";
import { feedback } from "@/db/schema";
import { and, desc, eq, gt, isNull } from "drizzle-orm";
const cost = z.number().int().min(0).max(100000);
const rate = z.object({ shipping: cost, cod: cost.nullable() });
export type Rates = Partial<
  Record<(typeof methods)[number], z.infer<typeof rate>>
>;
export function rates(): Rates {
  return z
    .partialRecord(z.enum(methods), rate)
    .parse(JSON.parse(process.env.PIXEA_DELIVERY ?? "{}"));
}
export async function reward(email?: string | null) {
  if (!email) return;
  return db().query.feedback.findFirst({
    where: and(
      eq(feedback.email, email),
      isNull(feedback.redeemedBy),
      gt(feedback.percent, 0),
    ),
    orderBy: desc(feedback.percent),
  });
}

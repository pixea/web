"use server";

import { can } from "@/lib/acl";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import getDb from "@/db";
import { feedbackPolicy } from "@/db/schema";
import { parsePolicy, rewardTestsEnabled } from "@/shop/rewards";

export async function saveFeedbackPolicy(revision: number, input: unknown) {
  if (!rewardTestsEnabled() || !can((await auth())?.user, "backOffice"))
    return "forbidden";
  const values = parsePolicy(input);
  if (!values || !Number.isSafeInteger(revision) || revision < 0)
    return "invalid";
  const db = getDb();
  const next = { ...values, revision: revision + 1 };
  const saved =
    revision === 0
      ? await db
          .insert(feedbackPolicy)
          .values({ id: 1, ...next })
          .onConflictDoNothing()
          .returning({ id: feedbackPolicy.id })
      : await db
          .update(feedbackPolicy)
          .set(next)
          .where(
            and(
              eq(feedbackPolicy.id, 1),
              eq(feedbackPolicy.revision, revision),
            ),
          )
          .returning({ id: feedbackPolicy.id });
  if (!saved.length) return "stale";
  revalidatePath("/[locale]/rewards", "page");
  return "saved";
}

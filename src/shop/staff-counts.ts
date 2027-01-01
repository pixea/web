import getDb from "@/db";
import { groupAttention } from "./attention";
import { checks } from "./attention-checks";
import { waitingReviews } from "./feedback";
import { waitingForReview } from "./photo-review";
import { readyToSend } from "./dispatch-queue";
import { inProduction } from "./print-queue";
import { runningLow } from "./stock";
import { inboxEnabled } from "./support-mail";
import { openTickets } from "./tickets";

export type StaffCounts = {
  attention?: number;
  review?: number;
  production?: number;
  dispatch?: number;
  materials?: number;
  messages?: number;
  feedback?: number;
};

export async function staffCounts(): Promise<StaffCounts> {
  const [
    attention,
    review,
    production,
    dispatch,
    materials,
    messages,
    feedback,
  ] = await Promise.all([
    checks("en")
      .then(
        ({ sources, now, calendar }) =>
          groupAttention(sources, "", 0, now, calendar).length,
      )
      .catch(() => undefined),
    waitingForReview(getDb().$client).catch(() => undefined),
    inProduction(getDb().$client).catch(() => undefined),
    readyToSend(getDb().$client).catch(() => undefined),
    runningLow(getDb().$client).catch(() => undefined),
    openTickets(getDb().$client, inboxEnabled()).catch(() => undefined),
    waitingReviews(getDb().$client).catch(() => undefined),
  ]);
  return {
    attention,
    review,
    production,
    dispatch,
    materials,
    messages,
    feedback,
  };
}

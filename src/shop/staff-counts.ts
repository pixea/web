import getDb from "@/db";
import { groupAttention } from "./attention";
import { checks } from "./attention-checks";
import { inboxEnabled } from "./support-mail";
import { openTickets } from "./tickets";

export type StaffCounts = { attention?: number; messages?: number };

export async function staffCounts(): Promise<StaffCounts> {
  const [attention, messages] = await Promise.all([
    checks("en")
      .then(({ sources, now }) => groupAttention(sources, "", 0, now).length)
      .catch(() => undefined),
    openTickets(getDb().$client, inboxEnabled()).catch(() => undefined),
  ]);
  return { attention, messages };
}

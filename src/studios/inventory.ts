import { uuidV4 } from "../utils/uuid.ts";

export function inventoryState(
  path: string,
  uploaded: number,
  now: number,
  audit?: { reason: string | null; since: number | null },
) {
  if (audit?.reason) return audit.reason;
  const [type, source, first, second, ...extra] = path.split("/");
  if (
    !audit ||
    (type !== "original" && type !== "thumbnail") ||
    extra.length ||
    !uuidV4.test(first) ||
    (source === "gallery"
      ? !uuidV4.test(second)
      : !/^[0-9a-f]{64}$/.test(source) || second !== undefined)
  )
    return "uncertain";
  const cutoff = now - 86400000;
  if (uploaded > cutoff) return "recent";
  // An old object may have lost its final reference moments ago.
  return audit.since && audit.since >= uploaded && audit.since <= cutoff
    ? "unreferenced"
    : "waiting";
}

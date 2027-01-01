import { defaults, history } from "@/lib/shop-details";
import { fields, flatten } from "./fields";

export async function readSettings(db: D1Database) {
  const [versions, invoice] = await Promise.all([
    history(db),
    db.prepare("SELECT 1 FROM invoice LIMIT 1").first(),
  ]);
  const past = (versions ?? []).map(
    ({ id, details, changedAt, changedBy }, i) => {
      const now = flatten(details);
      const before = flatten(versions?.[i + 1]?.details ?? defaults);
      return {
        id,
        changedBy,
        date: new Date(changedAt),
        changes: fields
          .filter((name) => now[name] !== before[name])
          .map((name) => ({ name, from: before[name], to: now[name] })),
      };
    },
  );
  return {
    current: flatten(versions?.[0]?.details ?? defaults),
    revision: versions?.[0]?.id ?? 0,
    locked: !!invoice,
    available: !!versions,
    past,
  };
}

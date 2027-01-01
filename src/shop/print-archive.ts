import getDb from "@/db";
import type { Locales } from "@/i18n/locales";
import { fitsZip } from "./archive";
import { missingPhotos, printJob } from "./print-job";
import { printOrders, type JobKey } from "./print-queue";

/** One request can only read so many photos. */
export const archiveLimits = { jobs: 60, photos: 400 };

/** The photos of chosen jobs, corrected ones included. Several orders get a
 *  folder each. With a photo, only that one from a single job. */
export async function printArchive(
  keys: JobKey[],
  locale: Locales,
  photo?: string,
) {
  const fail = (
    error: "changed" | "missing" | "large",
    references: string[] = [],
  ) => ({ error, references });
  if (!keys.length) return fail("changed");
  if (keys.length > archiveLimits.jobs) return fail("large");
  const orders = await printOrders(
    getDb().$client,
    keys.map(({ orderId }) => orderId),
  );
  const parts = [];
  const gone: string[] = [];
  let found = 0;
  for (const order of orders) {
    const wanted = new Set(
      keys.flatMap((key) => (key.orderId === order.id ? [key.itemId] : [])),
    );
    found += order.jobs.filter(({ itemId }) => wanted.has(itemId)).length;
    if (order.photosGone) {
      gone.push(order.reference);
      continue;
    }
    const lines = order.jobs.map(({ line }) => line);
    const { entries, originals } = printJob(
      { reference: order.reference, snapshot: { lines } },
      locale,
      (line, file) => wanted.has(line.item.id) && (!photo || file.id === photo),
    );
    if (!originals.length) {
      gone.push(order.reference);
      continue;
    }
    parts.push({ reference: order.reference, entries, originals });
  }
  if (found !== keys.length) return fail("changed");
  const originals = parts.flatMap((part) => part.originals);
  const entries = parts.flatMap(({ reference, entries }) =>
    parts.length > 1
      ? entries.map((entry) => ({
          ...entry,
          name: reference + "/" + entry.name,
        }))
      : entries,
  );
  if (originals.length > archiveLimits.photos || !fitsZip(entries))
    return fail("large");
  const missing = await missingPhotos(originals);
  const broken = parts.filter((part) =>
    part.originals.some(({ key }) => missing.has(key)),
  );
  gone.push(...broken.map(({ reference }) => reference));
  if (gone.length) return fail("missing", gone);
  return {
    entries,
    name: parts.length > 1 ? "Pixea" : "Pixea-" + parts[0].reference,
  };
}

export function archiveUrl(keys: JobKey[], locale: Locales, photo?: string) {
  const query = new URLSearchParams({ locale, ...(photo && { photo }) });
  for (const { orderId, itemId } of keys)
    query.append("job", orderId + ":" + itemId);
  return "/api/staff/print?" + query;
}

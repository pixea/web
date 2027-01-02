import { auth } from "@/auth";
import getDb from "@/db";
import type { Locales } from "@/i18n/locales";
import { can } from "@/lib/acl";
import { advanceJob, undoJob } from "./fulfilment";
import { heldChange } from "./held-change";
import { findOrder } from "./orders";
import { archiveUrl, printArchive } from "./print-archive";
import {
  finishJob,
  printed,
  printOrder,
  printOrders,
  reopenJob,
  reportMisprint,
  resolveMisprint,
  startJobs,
  type JobKey,
  type Report,
} from "./print-queue";

/* The steps of production, for the website and the staff MCP server. */

const staff = async () => can((await auth())?.user, "backOffice");

/** Moves an order on once everything in it is printed. */
async function advancePrinted(orderId: string, undoable: boolean) {
  const order = await printOrder(getDb().$client, orderId);
  return (
    !!order &&
    printed(order) &&
    !!(await advanceJob(orderId, order.revision, "prepared", "", { undoable }))
  );
}

/** Checks the photos first, so nothing starts without them. An order with a
 *  missing photo is left out and named, and the others still start. */
export async function startPrinting(keys: JobKey[], locale: Locales) {
  if (!(await staff())) return { error: "changed" as const, references: [] };
  const db = getDb().$client;
  let wanted = keys;
  let skipped: string[] = [];
  let archive = await printArchive(wanted, locale);
  if ("error" in archive && archive.error === "missing") {
    skipped = archive.references;
    const orders = await printOrders(
      db,
      keys.map(({ orderId }) => orderId),
    );
    wanted = keys.filter(({ orderId }) => {
      const order = orders.find(({ id }) => id === orderId);
      return order && !skipped.includes(order.reference);
    });
    if (wanted.length) archive = await printArchive(wanted, locale);
  }
  if ("error" in archive) return archive;
  if (!(await startJobs(db, wanted)))
    return { error: "changed" as const, references: [] };
  return { url: archiveUrl(wanted, locale), skipped };
}

export async function finishPrinting(key: JobKey, undoable = true) {
  if (!(await staff())) return false;
  if (!(await finishJob(getDb().$client, key))) return false;
  return (await advancePrinted(key.orderId, undoable)) ? "moved" : "done";
}

/** For an order that was printed but is still in production, for example
 *  because somebody took its status back. */
export async function movePrinted(orderId: string, undoable = true) {
  return (await staff()) && advancePrinted(orderId, undoable);
}

export async function reopenPrinting(key: JobKey) {
  if (!(await staff())) return false;
  const order = await findOrder(key.orderId);
  if (order?.status === "prepared") {
    const held = await heldChange(order);
    if (held?.previous !== "processed") return false;
    if (!(await undoJob(order.id, held.id))) return false;
  }
  return reopenJob(getDb().$client, key);
}

export async function reportSpoiled(report: Report) {
  return (await staff()) && reportMisprint(getDb().$client, report);
}

export async function finishReprint(id: string, undoable = true) {
  if (!(await staff())) return false;
  const orderId = await resolveMisprint(getDb().$client, id);
  if (!orderId) return false;
  return (await advancePrinted(orderId, undoable)) ? "moved" : "done";
}

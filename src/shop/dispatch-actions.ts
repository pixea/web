"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  handOver,
  markDelivered,
  packOrder,
  undoDispatch,
  unpackOrder,
} from "./dispatch";

const id = z.string().min(1).max(100);
const refresh = () => revalidatePath("/[locale]/orders", "layout");

export async function packAction(orderId: string, tracking: string) {
  const ok =
    id.safeParse(orderId).success &&
    z.string().max(100).safeParse(tracking).success &&
    (await packOrder(orderId, tracking));
  refresh();
  return ok;
}

export async function unpackAction(orderId: string) {
  const ok = id.safeParse(orderId).success && (await unpackOrder(orderId));
  refresh();
  return ok;
}

export async function handOverAction(orderIds: string[]) {
  const parsed = z.array(id).min(1).max(100).safeParse(orderIds);
  const sent = parsed.success ? await handOver(parsed.data) : 0;
  refresh();
  return sent;
}

export async function deliveredAction(orderId: string) {
  const ok = id.safeParse(orderId).success && (await markDelivered(orderId));
  refresh();
  return ok;
}

export async function undoDispatchAction(orderIds: string[]) {
  const parsed = z.array(id).min(1).max(100).safeParse(orderIds);
  const undone = parsed.success ? await undoDispatch(parsed.data) : 0;
  refresh();
  return undone;
}

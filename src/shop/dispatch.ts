import { auth } from "@/auth";
import getDb from "@/db";
import { can } from "@/lib/acl";
import { findParcels, packParcel, unpackParcel } from "./dispatch-queue";
import { advanceJob, undoJob } from "./fulfilment";
import { heldChange } from "./held-change";
import { findOrder } from "./orders";

/* The steps of packing and sending, for the website and the staff MCP
   server. */

const staff = async () => can((await auth())?.user, "backOffice");

export async function packOrder(orderId: string, tracking = "") {
  return (await staff()) && packParcel(getDb().$client, orderId, tracking);
}

export async function unpackOrder(orderId: string) {
  return (await staff()) && unpackParcel(getDb().$client, orderId);
}

/** Packed parcels leave the shop. Returns how many did. */
export async function handOver(orderIds: string[], undoable = true) {
  if (!(await staff())) return 0;
  const parcels = await findParcels(getDb().$client, orderIds);
  let sent = 0;
  for (const { order, packed } of parcels) {
    if (order.status !== "prepared" || !packed) continue;
    // Somebody collects it in person, so it is never on its way.
    if (order.snapshot.checkout.delivery === "personal") continue;
    if (
      await advanceJob(order.id, order.revision, "delivery", "", { undoable })
    )
      sent++;
  }
  return sent;
}

/** It has reached the customer. */
export async function markDelivered(orderId: string, undoable = true) {
  if (!(await staff())) return false;
  const [parcel] = await findParcels(getDb().$client, [orderId]);
  if (!parcel || parcel.blocked === "correction") return false;
  const { order, packed } = parcel;
  const collected =
    order.status === "prepared" &&
    !!packed &&
    order.snapshot.checkout.delivery === "personal";
  if (order.status !== "delivery" && !collected) return false;
  return !!(await advanceJob(order.id, order.revision, "delivered", "", {
    undoable,
  }));
}

/** Takes back the last step while the customer has not heard about it. */
export async function undoDispatch(orderIds: string[]) {
  if (!(await staff())) return 0;
  let undone = 0;
  for (const id of orderIds) {
    const order = await findOrder(id);
    if (!order || !["delivery", "delivered"].includes(order.status)) continue;
    const held = await heldChange(order);
    if (held && (await undoJob(id, held.id))) undone++;
  }
  return undone;
}

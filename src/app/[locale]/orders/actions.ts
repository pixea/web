"use server";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import db from "@/db";
import { orders, settings } from "@/db/schema";
import { auth } from "@/auth";
import { readOrder } from "@/shop/orders";
import { flush } from "@/shop/mail";
import { materialsSchema, rewardSchema, statuses } from "@/shop/model";
import { z } from "zod";

export async function changeOrder(
  id: string,
  revision: number,
  data: FormData,
) {
  const order = await readOrder(id, true);
  if (!order || order.revision !== revision) throw new Error("Refresh order");
  const status = z.enum(statuses).parse(data.get("status"));
  const paid = data.has("paid");
  const note = z.string().trim().max(2000).parse(data.get("note"));
  const snapshot = order.snapshot;
  if (note) snapshot.notes.push({ date: new Date().toISOString(), text: note });
  const changed = status !== order.status;
  if (["delivered"].includes(order.status) && changed)
    throw new Error("Final order");
  const DB = db().$client;
  const update = DB.prepare(
    'UPDATE "order" SET status=?,paid=?,snapshot=?,revision=revision+1,updated=CURRENT_TIMESTAMP WHERE id=? AND revision=?',
  ).bind(status, paid ? 1 : 0, JSON.stringify(snapshot), id, revision);
  const statements = [update];
  if (changed || note) {
    // SQLite changes() is connection-local inside a D1 batch.
    statements.push(
      DB.prepare(
        "INSERT INTO outbox (id,orderId,staff,status,note,revision,noteOnly) SELECT ?,?,0,?,?,?,? WHERE changes()=1",
      ).bind(
        crypto.randomUUID(),
        id,
        status,
        note,
        revision + 1,
        changed ? 0 : 1,
      ),
    );
  }
  const [result] = await DB.batch(statements);
  if (!result.meta.changes) throw new Error("Refresh order");
  if (changed || note) after(() => flush(id));
  revalidatePath("/[locale]/orders", "layout");
}
export async function retry(id: string) {
  if (await readOrder(id, true)) await flush(id);
  revalidatePath("/[locale]/orders", "layout");
}
export async function recordCosts(
  orderId: string,
  lineId: string,
  revision: number,
  input: unknown,
) {
  const order = await readOrder(orderId, true);
  if (!order || order.revision !== revision) return false;
  const line = order.snapshot.lines.find((l) => l.id === lineId);
  const costs = materialsSchema.safeParse(input);
  if (!line || !costs.success) return false;
  line.actual = costs.data;
  const updated = await db()
    .update(orders)
    .set({ snapshot: order.snapshot, revision: revision + 1 })
    .where(and(eq(orders.id, orderId), eq(orders.revision, revision)))
    .returning({ id: orders.id })
    .get();
  revalidatePath("/[locale]/orders", "layout");
  return !!updated;
}
export async function saveReward(form: FormData) {
  if ((await auth())?.user.role !== "admin") return;
  const values = String(form.get("values"))
    .split(",")
    .map((n) => n.trim())
    .filter(Boolean)
    .map(Number);
  const reward = rewardSchema.parse({
    values,
    threshold: Math.round(Number(form.get("threshold")) * 100),
  });
  await db()
    .insert(settings)
    .values({ id: 1, reward })
    .onConflictDoUpdate({ target: settings.id, set: { reward } });
  revalidatePath("/[locale]/orders", "page");
}

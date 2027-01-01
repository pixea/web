"use server";
import { currentShipping } from "@/shop/current-shipping";

import { can } from "@/lib/acl";
import { z } from "zod";
import { auth } from "@/auth";
import getDb from "@/db";
import { orderItemSchema, orderItemFileSchema } from "@/db/validation";
import { activeProducts } from "@/shop/cart/editor";
import { quoteItem } from "@/utils/pricing";
import { shippingQuote } from "@/shop/delivery";
import { digest, options } from "@/shop/orders";
import { flush } from "@/shop/mail";
import type { Snapshot } from "@/shop/model";
import { correctionOrder, requests, previewSnapshot } from "./records";
import { changes, draft, draftItem, type RequestItem } from "./compare";

function message(order: string, id: string, staff: boolean) {
  return getDb()
    .$client.prepare(
      `INSERT INTO outbox (id,orderId,staff,status,revision,created)
    SELECT ?,id,?,status,revision,strftime('%Y-%m-%dT%H:%M:%fZ','now') FROM "order" WHERE id=? AND changes()=1`,
    )
    .bind("correction-" + id + "-" + Number(staff), Number(staff), order);
}

export async function requestCorrection(
  orderId: string,
  version: number,
  flags: RequestItem[],
) {
  const order = await correctionOrder(orderId, true);
  const admin = (await auth())?.user;
  if (
    !order ||
    !can(admin, "backOffice") ||
    !admin.id ||
    order.cancelledAt ||
    order.status === "delivered"
  )
    return false;
  const parsed = z
    .array(
      z.object({
        line: z.string().optional(),
        photo: z.string().optional(),
        note: z.string().trim().min(1).max(1000),
      }),
    )
    .min(1)
    .safeParse(flags);
  if (!parsed.success || !Number.isSafeInteger(version)) return false;
  for (const flag of parsed.data) {
    const target = order.snapshot.lines.find(
      (line) => line.item.id === flag.line,
    );
    if (
      (flag.line && !target) ||
      (flag.photo &&
        !target?.item.files.items.some((file) => file.id === flag.photo))
    )
      return false;
  }
  const id = crypto.randomUUID();
  const db = getDb().$client;
  const [created] = await db.batch([
    db
      .prepare(
        `INSERT INTO orderCorrection(id,orderId,version,requestedBy,flags)
      SELECT ?,id,?,?,? FROM "order" WHERE id=? AND status<>'delivered' AND cancelledAt IS NULL
      AND (SELECT count(*) FROM orderCorrection WHERE orderId=?)=?
      ON CONFLICT DO NOTHING`,
      )
      .bind(
        id,
        version + 1,
        admin.id,
        JSON.stringify(parsed.data),
        orderId,
        orderId,
        version,
      ),
    message(orderId, id, false),
  ]);
  if (!created.meta.changes) {
    const [existing] = await requests(orderId);
    return (
      existing?.version === version + 1 &&
      existing.requestedBy === admin.id &&
      digest(existing.flags) === digest(parsed.data)
    );
  }
  await flush(orderId);
  return true;
}

const itemSchema = orderItemSchema
  .pick({
    id: true,
    productId: true,
    size: true,
    configuration: true,
    comment: true,
    files: true,
  })
  .extend({
    files: orderItemSchema.shape.files.extend({
      items: z
        .array(
          orderItemFileSchema.pick({ id: true, s3Key: true, pieces: true }),
        )
        .min(1),
    }),
  });

export async function reviewCorrection(
  orderId: string,
  requestId: string,
  proposal: ReturnType<typeof draft>,
  answers: string[],
  confirm?: string,
) {
  const order = await correctionOrder(orderId);
  if (!order || order.cancelledAt || order.status === "delivered")
    return { error: "closed" } as const;
  const [record] = await requests(orderId);
  if (!record || record.id !== requestId) return { error: "closed" } as const;
  if (record.response) return { submitted: true } as const;
  const items = z.array(itemSchema).min(1).safeParse(proposal?.items);
  const replies = z
    .array(z.string().trim().max(1000))
    .length(record.flags.length)
    .safeParse(answers);
  if (!items.success || !replies.success) return { error: "invalid" } as const;
  const original = order.snapshot;
  const config = await currentShipping();
  const delivery =
    config &&
    shippingQuote(
      { ...config, billing: !!original.checkout.billing },
      { ...proposal?.checkout, billing: original.checkout.billing },
    );
  if (
    !delivery ||
    (order.paid && delivery.checkout.payment !== original.checkout.payment)
  )
    return { error: "details" } as const;

  const sources = new Map(
    [
      ...original.lines.flatMap((line) => line.item.files.items),
      ...record.uploads,
    ].map((file) => [digest(file.s3Key), file]),
  );
  const products = await activeProducts(original.locale);
  const lines: Snapshot["lines"] = [];
  for (const input of items.data) {
    if (!input.id || lines.some((line) => line.item.id === input.id))
      return { error: "invalid" } as const;
    const product = products.find((product) => product.id === input.productId);
    const files = [];
    const seen = new Set<string>();
    for (const entry of input.files.items) {
      const source = sources.get(entry.s3Key);
      if (!source || !entry.id || seen.has(entry.id))
        return { error: "invalid" } as const;
      seen.add(entry.id);
      const previous = original.lines
        .find((line) => line.item.id === input.id)
        ?.item.files.items.find(
          (file) => file.id === entry.id && file.s3Key === source.s3Key,
        );
      files.push({
        ...source,
        id: entry.id,
        pieces: entry.pieces,
        crop: previous?.crop,
      });
    }
    const accepted = original.lines.find((line) => line.item.id === input.id);
    const comment = (input.comment ?? accepted?.item.comment) || undefined;
    const candidate = {
      ...input,
      comment,
      files: { ...input.files, items: files },
    };
    if (
      accepted &&
      digest(draftItem(accepted.item)) === digest(draftItem(candidate))
    ) {
      lines.push({ ...accepted, item: { ...accepted.item, comment } });
      continue;
    }
    const quote = quoteItem(product, candidate);
    if (!product || !quote.ok) return { error: "invalid" } as const;
    lines.push({
      item: quote.item,
      name: product.name,
      options: {
        en: options(product, quote.item, "en"),
        sk: options(product, quote.item, "sk"),
      },
      quantity: quote.quantity,
      perPhoto: quote.perPhoto,
      cents: quote.cents,
    });
  }
  const total = lines.reduce(
    (sum, line) => sum + line.cents,
    delivery.deliveryFee + delivery.paymentFee,
  );
  if (!Number.isSafeInteger(total) || total <= 0)
    return { error: "invalid" } as const;
  const snapshot: Snapshot = {
    locale: original.locale,
    lines,
    ...delivery,
    total,
  };
  const reply = { answers: replies.data, snapshot };
  const revision = digest([reply, order.paid, order.settledCents]);
  const diff = changes(original, snapshot, original.locale);
  const answered = record.flags.every(
    (flag, index) =>
      replies.data[index] ||
      diff.some(
        (change) =>
          change.line === flag.line &&
          (!flag.photo || change.photo === flag.photo),
      ),
  );
  if (!confirm)
    return { preview: previewSnapshot(snapshot), revision, answered } as const;
  if (revision !== confirm || !answered) return { error: "changed" } as const;

  const db = getDb().$client;
  const [updated] = await db.batch([
    db
      .prepare(
        `UPDATE orderCorrection SET submittedAt=?,response=? WHERE id=? AND orderId=? AND submittedAt IS NULL
      AND EXISTS(SELECT 1 FROM "order" WHERE id=? AND status<>'delivered' AND cancelledAt IS NULL AND paid=? AND settledCents IS ?)`,
      )
      .bind(
        new Date().toISOString(),
        JSON.stringify(reply),
        record.id,
        orderId,
        orderId,
        Number(order.paid),
        order.settledCents,
      ),
    message(orderId, record.id, true),
  ]);
  if (!updated.meta.changes) return { error: "changed" } as const;
  await flush(orderId);
  return { submitted: true } as const;
}

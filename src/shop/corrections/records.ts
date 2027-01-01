import { can } from "@/lib/acl";
import { desc, eq } from "drizzle-orm";
import { auth } from "@/auth";
import { editorPhoto } from "@/utils/photo-fit";
import getDb from "@/db";
import { orderCorrections } from "@/db/schema";
import type { OrderItemFilePayload } from "@/db/validation";
import { digest, findOrder, personalOrder } from "@/shop/orders";
import type { Snapshot } from "@/shop/model";

export const enabled = () => process.env.PIXEA_CORRECTIONS === "1";

export async function correctionOrder(id: string, staff = false) {
  if (!enabled()) return;
  const user = (await auth())?.user;
  if (staff) return can(user, "backOffice") ? findOrder(id) : undefined;
  if (user?.verified) return personalOrder(id);
}

export async function requests(id: string) {
  return getDb()
    .select()
    .from(orderCorrections)
    .where(eq(orderCorrections.orderId, id))
    .orderBy(desc(orderCorrections.version));
}

export function previewFile(file: OrderItemFilePayload) {
  return { ...editorPhoto(file), s3Key: digest(file.s3Key) };
}

export function previewSnapshot(snapshot: Snapshot): Snapshot {
  return {
    ...snapshot,
    bank: undefined,
    lines: snapshot.lines.map((line) => ({
      ...line,
      item: {
        ...line.item,
        pricing: undefined,
        files: {
          ...line.item.files,
          items: line.item.files.items.map(previewFile),
        },
      },
    })),
  };
}

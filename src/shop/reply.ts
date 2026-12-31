"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { accountOrder } from "@/shop/orders";
import { recordReply } from "@/shop/conversation";
import { uuidV4 } from "@/utils/uuid";

type State = { nonce: string; sent?: boolean; draft?: string };

export async function reply(
  id: string,
  state: State,
  form: FormData,
): Promise<State> {
  const user = (await auth())?.user;
  const text = String(form.get("message") ?? "").trim();
  const failed = {
    nonce: state.nonce,
    draft: text.slice(0, 2000),
    sent: false,
  };
  if (
    !user?.verified ||
    !text ||
    text.length > 2000 ||
    !uuidV4.test(state.nonce)
  )
    return failed;
  const order = await accountOrder(id, user);
  if (!order || order.cancelledAt) return failed;
  if (!(await recordReply(id, "web-" + state.nonce, text))) return failed;
  revalidatePath("/[locale]/receipt/[id]", "page");
  return { nonce: crypto.randomUUID(), sent: true };
}

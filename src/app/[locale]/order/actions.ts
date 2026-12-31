"use server";

import { cookies } from "next/headers";
import { shareCookie } from "@/db/phone";
import { and, eq } from "drizzle-orm";
import { getLocale } from "next-intl/server";
import { after } from "next/server";
import getDb from "@/db";
import { readCart } from "@/db/cart";
import { orders } from "@/db/schema";
import type { Locales } from "@/i18n/locales";
import { termsVersion } from "@/lib/policies";
import { buyer, digest, originalsPresent, quoteCart } from "@/shop/orders";
import { merchant, shipping, shippingQuote } from "@/shop/delivery";
import { commitOrder } from "@/shop/submit";
import { flush } from "@/shop/mail";
import type { Details } from "@/shop/model";

async function acceptedOrder(owner: string, checkoutKey: string) {
  const order = await getDb().query.orders.findFirst({
    columns: { id: true },
    where: and(eq(orders.checkoutKey, checkoutKey), eq(orders.owner, owner)),
  });
  return order?.id;
}

export async function recoverOrder(revision: string) {
  if (typeof revision !== "string" || !/^[a-f0-9]{64}$/.test(revision))
    return { error: "changed" } as const;
  const customer = await buyer();
  if (!customer || (customer.user && !customer.user.verified))
    return { error: "changed" } as const;
  const { owner } = customer;
  const id = await acceptedOrder(owner, digest([owner, revision]));
  return id ? { id } : ({ error: "retry" } as const);
}

export async function placeOrder(
  details: Details,
  revision: string,
  reviewedShipping: string,
  agreedTerms: string,
) {
  if (typeof revision !== "string" || typeof reviewedShipping !== "string")
    return { error: "changed" } as const;
  const customer = await buyer();
  if (!customer) return { error: "changed" } as const;
  const { account, owner, user } = customer;
  const checkoutKey = digest([owner, revision]);
  const db = getDb();
  const previous = () => acceptedOrder(owner, checkoutKey);

  try {
    const existing = await previous();
    if (existing) return { id: existing };
    const config = shipping();
    if (!config || digest([config, merchant()]) !== reviewedShipping)
      return { error: "changed" } as const;
    const locale = (await getLocale()) as Locales;
    const version = await termsVersion(locale);
    if (!version || agreedTerms !== version)
      return { error: "changed" } as const;
    const fees = shippingQuote(config, details);
    if (
      !fees ||
      (user &&
        (!user.verified || user.email?.toLowerCase() !== fees.checkout.email))
    )
      return { error: "invalid" } as const;
    const cart = await readCart();
    const resume = cart?.access?.resume;
    if (resume && resume.email.toLowerCase() !== fees.checkout.email)
      return { error: "recipient" } as const;
    if (
      (cart?.access && (!resume || user)) ||
      cart?.content.items?.some((i) => i.needsConfirmation)
    )
      return { error: "changed" } as const;
    const quote = cart && (await quoteCart(cart));
    if (!cart || !quote || quote.revision !== revision) {
      const completed = await previous();
      return completed ? { id: completed } : ({ error: "changed" } as const);
    }
    const total = quote.subtotal + fees.deliveryFee + fees.paymentFee;
    if (!Number.isSafeInteger(total) || total > 2147483647)
      return { error: "invalid" } as const;
    if (!(await originalsPresent(cart, quote.lines)))
      return { error: "missing" } as const;
    const id = await commitOrder(
      db.$client,
      cart,
      account,
      owner,
      checkoutKey,
      {
        ...fees,
        lines: quote.lines,
        reward: quote.reward,
        locale,
        total,
        terms: {
          version,
          accepted: new Date().toISOString(),
          ...(config.billing && {
            invoiceDelivery: "pdf-and-paper-v1" as const,
          }),
        },
      },
      quote.catalog,
      quote.award,
      quote.prices,
    );
    if (id) {
      if (resume) (await cookies()).delete(shareCookie);
      after(() => flush(id));
      return { id };
    }
    const completed = await previous();
    return completed ? { id: completed } : ({ error: "changed" } as const);
  } catch {
    return { error: "retry" } as const;
  }
}

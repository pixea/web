"use server";
import { cookies } from "next/headers";
import { shareCookie } from "@/db/phone";
import { getLocale } from "next-intl/server";
import type { Locales } from "@/i18n/locales";
import type { Details } from "@/shop/model";
import { acceptCheckout, recoverOrder as recover } from "@/shop/checkout";

export async function recoverOrder(revision: string) {
  return recover(revision);
}

export async function placeOrder(
  details: Details,
  revision: string,
  reviewedShipping: string,
  agreedTerms: string,
) {
  return acceptCheckout(
    (await getLocale()) as Locales,
    details,
    revision,
    reviewedShipping,
    agreedTerms,
    async () => {
      (await cookies()).delete(shareCookie);
    },
  );
}

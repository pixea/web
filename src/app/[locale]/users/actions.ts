"use server";
import { getLocale } from "next-intl/server";
import { redirect } from "next/navigation";
import {
  addCustomer as add,
  saveUserAction as save,
  deleteUserAction as remove,
} from "@/shop/users";

async function apply(action: typeof save, prev: unknown, form: FormData) {
  const result = await action(prev, form);
  if (result.message === "forbidden") {
    const locale = await getLocale();
    redirect(`/auth?redirect=${encodeURIComponent(`/${locale}/users`)}`);
  }
  return result;
}
export async function saveUserAction(prev: unknown, form: FormData) {
  return apply(save, prev, form);
}
export async function deleteUserAction(prev: unknown, form: FormData) {
  return apply(remove, prev, form);
}

export async function addCustomerAction(input: Parameters<typeof add>[0]) {
  return add(input);
}

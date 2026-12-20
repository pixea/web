import { redirect } from "next/navigation";
import { getLocale } from "next-intl/server";
export default async function Selection() {
  redirect((await getLocale()) === "sk" ? "/sk/objednavka" : "/en/order");
}

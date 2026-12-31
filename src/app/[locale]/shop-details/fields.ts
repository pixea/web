import type { ShopDetails } from "@/lib/shop-details";

/** The form's fields in the order they are shown, by their place in
 *  ShopDetails. */
export const fields = [
  "email",
  "phone",
  "shop.street",
  "shop.zip",
  "shop.city",
  "seller.name",
  "seller.street",
  "seller.zip",
  "seller.city",
  "seller.companyId",
  "seller.taxId",
  "seller.vatId",
  "seller.register",
  "registerUrl",
] as const;

export type FieldName = (typeof fields)[number];
export type Values = Record<FieldName, string>;

/** What an admin types to confirm a change, the same in both languages. */
export const word = "pixea";

export function flatten(details: ShopDetails) {
  return Object.fromEntries(
    fields.map((name) => {
      const [group, key] = name.split(".");
      const value = details[group as keyof ShopDetails] as
        string | Record<string, string>;
      return [name, typeof value === "string" ? value : value[key]];
    }),
  ) as Values;
}

const labels = {
  "shop.street": "shopStreet",
  "shop.zip": "shopZip",
  "shop.city": "shopCity",
  "seller.street": "sellerStreet",
  "seller.zip": "sellerZip",
  "seller.city": "sellerCity",
} as const;

/** Field names that stay clear outside their section. */
export const label = (name: FieldName) =>
  name in labels
    ? labels[name as keyof typeof labels]
    : (name.replace("seller.", "") as
        | "email"
        | "phone"
        | "name"
        | "companyId"
        | "taxId"
        | "vatId"
        | "register"
        | "registerUrl");

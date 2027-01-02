import { auth } from "@/auth";
import getDb from "@/db";
import { can } from "@/lib/acl";
import { customerList, groups, inGroup } from "@/shop/customers";
import { csv } from "@/utils/csv";

/** The customers of one group as a spreadsheet. */
export async function GET(request: Request) {
  if (!can((await auth())?.user, "backOffice"))
    return new Response(null, { status: 404 });
  const query = new URL(request.url).searchParams;
  const sk = query.get("locale") !== "en";
  const group = groups.find((value) => value === query.get("group")) ?? "all";
  const customers = await customerList(getDb().$client);
  return csv("pixea-customers", [
    sk
      ? [
          "meno",
          "e-mail",
          "firma",
          "objednávky",
          "zaplatené €",
          "posledná objednávka",
        ]
      : ["name", "email", "company", "orders", "paid €", "last order"],
    ...customers
      .filter((customer) => inGroup(customer, group))
      .map((customer) => [
        customer.name ?? "",
        customer.email ?? "",
        customer.company ?? "",
        String(customer.orders),
        (customer.paid / 100).toFixed(2),
        customer.last?.slice(0, 10) ?? "",
      ]),
  ]);
}

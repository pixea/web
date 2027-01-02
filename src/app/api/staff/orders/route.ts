import { auth } from "@/auth";
import getDb from "@/db";
import { can } from "@/lib/acl";
import { csv } from "@/utils/csv";
import { orderList } from "@/shop/order-list";
import { orderFilters } from "@/shop/order-query";

/** The list as a spreadsheet, with the same filters as on screen. */
export async function GET(request: Request) {
  if (!can((await auth())?.user, "backOffice"))
    return new Response(null, { status: 404 });
  const query = Object.fromEntries(new URL(request.url).searchParams);
  const sk = query.locale !== "en";
  const { rows } = await orderList(
    getDb().$client,
    orderFilters(query),
    sk ? "sk" : "en",
    { size: 5000 },
  );
  return csv("pixea-orders", [
    sk
      ? [
          "číslo",
          "prijatá",
          "zákazník",
          "produkt",
          "kusy",
          "stav",
          "platba",
          "zaplatené",
          "doručenie",
          "suma €",
        ]
      : [
          "number",
          "received",
          "customer",
          "product",
          "pieces",
          "status",
          "payment",
          "paid",
          "delivery",
          "total €",
        ],
    ...rows.map((row) => [
      row.reference,
      row.created.slice(0, 10),
      row.name,
      row.product ?? "",
      String(row.pieces),
      row.cancelled ? "cancelled" : row.status,
      row.payment ?? "",
      row.paid ? "1" : "0",
      row.delivery ?? "",
      (row.total / 100).toFixed(2),
    ]),
  ]);
}

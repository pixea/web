import { payments, tabs, type Filters } from "./order-list";

export type OrderQuery = Partial<
  Record<
    | "stage"
    | "history"
    | "product"
    | "customer"
    | "delivery"
    | "payment"
    | "page",
    string
  >
>;

/** What the address asks for. Anything unknown is left out. */
export function orderFilters(query: OrderQuery): Filters {
  return {
    tab:
      tabs.find((tab) => tab === query.stage) ??
      (query.history === "1" ? "delivered" : "open"),
    product:
      typeof query.product === "string" && query.product.length <= 100
        ? query.product || undefined
        : undefined,
    customer:
      typeof query.customer === "string" && query.customer.length <= 100
        ? query.customer || undefined
        : undefined,
    delivery: ["courier", "zbox", "personal"].find(
      (value) => value === query.delivery,
    ),
    payment: payments.find((value) => value === query.payment),
  };
}

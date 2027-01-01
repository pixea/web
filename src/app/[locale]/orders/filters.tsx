"use client";

import { useTransition } from "react";
import { Action } from "@/components/workspace-ui";
import { useRouter } from "@/i18n/navigation";

type Value = {
  product?: string;
  customer?: string;
  delivery?: string;
  payment?: string;
};

export function Filters({
  value,
  stage,
  products,
  sk,
}: {
  value: Value;
  stage?: string;
  products: { id: string; name: string }[];
  sk: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const go = (next: Value) =>
    start(() =>
      router.replace(
        {
          pathname: "/orders",
          query: Object.fromEntries(
            Object.entries({ ...next, stage }).filter(([, item]) => item),
          ),
        },
        { scroll: false },
      ),
    );
  const field = (
    key: keyof Value,
    label: string,
    any: string,
    options: [string, string][],
  ) => (
    <select
      aria-label={label}
      className="input min-w-0 xs:!w-auto xs:max-w-full"
      data-set={value[key] ? "" : undefined}
      value={value[key] ?? ""}
      onChange={({ target }) =>
        go({ ...value, [key]: target.value || undefined })
      }
    >
      <option value="">{any}</option>
      {options.map(([id, name]) => (
        <option key={id} value={id}>
          {name}
        </option>
      ))}
    </select>
  );
  return (
    <div
      className="my-4 grid grid-cols-2 items-center gap-2 xs:flex xs:flex-wrap xs:gap-3"
      aria-busy={pending}
    >
      {field(
        "product",
        sk ? "Produkt" : "Product",
        sk ? "Všetky produkty" : "All products",
        products.map(({ id, name }) => [id, name]),
      )}
      {field(
        "delivery",
        sk ? "Doručenie" : "Delivery",
        sk ? "Každé doručenie" : "Any delivery",
        [
          ["courier", sk ? "Kuriér" : "Courier"],
          ["zbox", "Z-BOX"],
          ["personal", sk ? "Osobný odber" : "Pickup"],
        ],
      )}
      {field(
        "payment",
        sk ? "Platba" : "Payment",
        sk ? "Každá platba" : "Any payment",
        [
          ["paid", sk ? "Zaplatené" : "Paid"],
          ["unpaid", sk ? "Nezaplatené" : "Not paid"],
          ["collection", sk ? "Dobierka" : "Cash on delivery"],
        ],
      )}
      {Object.values(value).some(Boolean) && (
        <Action type="button" onClick={() => go({})}>
          {sk ? "Zrušiť filtre" : "Clear filters"}
        </Action>
      )}
    </div>
  );
}

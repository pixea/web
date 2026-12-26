"use client";

import { useActionState } from "react";
import Image from "next/image";
import { Badge } from "@radix-ui/themes";
import { useLocale, useTranslations } from "next-intl";
import type { Product } from "@/db/schema";
import type { Locales } from "@/i18n/locales";
import { ActionToasts } from "@/components/actionToasts";
import { Records, RecordActions, RecordDates } from "../orders/records";
import { deleteProductAction } from "./actions";

type Row = Pick<
  Product,
  "id" | "name" | "description" | "status" | "image" | "created" | "updated"
>;

export default function ProductsTable({ products }: { products: Row[] }) {
  const t = useTranslations("Products");
  const locale = useLocale() as Locales;
  const [state, remove, pending] = useActionState(deleteProductAction, {
    message: "",
  });
  return (
    <>
      <Records
        items={products}
        search={(p) =>
          [p.name.en, p.name.sk, p.description[locale], t(p.status)].join(" ")
        }
        columns={[t("name"), t("status"), t("updated"), t("actions")]}
      >
        {(p) => (
          <>
            <td className="min-w-0">
              <div className="flex items-center gap-3">
                {p.image && (
                  <Image
                    src={p.image}
                    alt=""
                    width={64}
                    height={64}
                    className="size-12 shrink-0 rounded-3 object-cover sm:size-16"
                  />
                )}
                <div className="min-w-0 break-words">
                  <strong className="text-base font-semibold">
                    {p.name[locale]}
                  </strong>
                  {p.description[locale] && (
                    <p
                      className="mt-1 line-clamp-2 text-gray-11"
                      title={p.description[locale]}
                    >
                      {p.description[locale]}
                    </p>
                  )}
                </div>
              </div>
            </td>
            <td className="text-right sm:text-left">
              <Badge
                highContrast
                size="2"
                color={p.status === "active" ? "green" : "gray"}
              >
                {t(p.status)}
              </Badge>
            </td>
            <RecordDates created={p.created} updated={p.updated} />
            <RecordActions
              name={p.name[locale]}
              href={{ pathname: "/products/[id]", params: { id: p.id } }}
              remove={remove}
              pending={pending}
            />
          </>
        )}
      </Records>
      <ActionToasts state={state} />
    </>
  );
}

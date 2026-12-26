"use client";

import { useActionState } from "react";
import { PencilIcon, TrashIcon } from "@heroicons/react/24/solid";
import { Badge, Button, Flex, Table } from "@radix-ui/themes";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/routing";
import { DateTime } from "luxon";

import { Product } from "@/db/schema";
import { Locales } from "@/i18n/locales";
import { ActionToasts } from "@/components/actionToasts";

import { deleteProductAction } from "./actions";
import { ActionState } from "@/lib/utils";

const ProductsTable = ({ products }: { products: Product[] }) => {
  const t = useTranslations("Products");
  const locale = useLocale() as Locales;

  const [deleteState, deleteAction, deletePending] = useActionState(
    deleteProductAction,
    {} as ActionState,
  );

  return (
    <>
      <Table.Root>
        <Table.Header>
          <Table.Row align="center">
            <Table.ColumnHeaderCell>{t("name")}</Table.ColumnHeaderCell>
            <Table.ColumnHeaderCell>{t("description")}</Table.ColumnHeaderCell>
            <Table.ColumnHeaderCell>{t("status")}</Table.ColumnHeaderCell>
            <Table.ColumnHeaderCell>{t("created")}</Table.ColumnHeaderCell>
            <Table.ColumnHeaderCell>{t("updated")}</Table.ColumnHeaderCell>
            <Table.ColumnHeaderCell>{t("actions")}</Table.ColumnHeaderCell>
          </Table.Row>
        </Table.Header>

        <Table.Body>
          {products.map((product) => (
            <Table.Row key={product.id}>
              <Table.Cell>{product.name[locale]}</Table.Cell>
              <Table.Cell>{product.description[locale]}</Table.Cell>
              <Table.Cell>
                {product.status === "active" && (
                  <Badge size="2" color="green">
                    {t("active")}
                  </Badge>
                )}
                {product.status === "draft" && (
                  <Badge size="2" color="gray">
                    {t("draft")}
                  </Badge>
                )}
              </Table.Cell>
              <Table.Cell>
                {DateTime.fromISO(product.created, {
                  zone: "UTC",
                }).toRelative()}
              </Table.Cell>
              <Table.Cell>
                {DateTime.fromISO(product.updated, {
                  zone: "UTC",
                }).toRelative()}
              </Table.Cell>
              <Table.Cell>
                <Flex gap="2">
                  <Button variant="soft" asChild>
                    <Link
                      href={{
                        pathname: "/products/[id]",
                        params: { id: product.id },
                      }}
                    >
                      <PencilIcon className="size-4" /> {t("edit")}
                    </Link>
                  </Button>

                  <form action={deleteAction}>
                    <input type="hidden" name="id" value={product.id} />

                    <Button
                      variant="surface"
                      type="submit"
                      color="red"
                      loading={deletePending}
                    >
                      <TrashIcon className="size-3" /> {t("delete")}
                    </Button>
                  </form>
                </Flex>
              </Table.Cell>
            </Table.Row>
          ))}
        </Table.Body>
      </Table.Root>

      <ActionToasts state={deleteState} />
    </>
  );
};

export default ProductsTable;

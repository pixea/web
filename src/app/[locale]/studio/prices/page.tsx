import { Container } from "@radix-ui/themes";
import { getLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { PageHeading } from "@/components/workspace-ui";
import getDb from "@/db";
import type { Locales } from "@/i18n/locales";
import { studioPrices } from "@/studios/prices";
import { photographer } from "@/studios/server";
import PriceList from "./list";

export default async function PricesPage() {
  const owner = await photographer();
  if (!owner) notFound();
  const locale = (await getLocale()) as Locales;
  const sk = locale === "sk";
  const products = await studioPrices(getDb().$client, owner.userId, locale);
  return (
    <Container className="w-full" mt="5">
      <PageHeading
        title={sk ? "Môj cenník" : "My price list"}
        lead={
          sk
            ? "Ceny za kus so základnými možnosťami. Presnú cenu vždy ukáže košík."
            : "Prices per piece with the basic options. The cart always shows the exact price."
        }
      />
      <PriceList
        owner={owner.userId}
        products={products.map(({ id, name, image, percent, sizes }) => ({
          id,
          name,
          image,
          percent,
          sizes,
        }))}
      />
    </Container>
  );
}

import { Container } from "@radix-ui/themes";
import { DateTime } from "luxon";
import { getLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { Action, Card, PageHeading, Stats } from "@/components/workspace-ui";
import getDb from "@/db";
import type { Locales } from "@/i18n/locales";
import { Link } from "@/i18n/navigation";
import { money } from "@/shop/copy";
import { studioOrders } from "@/studios/orders";
import { photographer } from "@/studios/server";
import StudioOrders from "./list";

const month = () =>
  DateTime.now().setZone("Europe/Bratislava").startOf("month").toMillis();

export default async function StudioOrdersPage() {
  const owner = await photographer();
  if (!owner) notFound();
  const locale = (await getLocale()) as Locales;
  const sk = locale === "sk";
  const orders = await studioOrders(getDb().$client, owner.userId);
  const since = month();
  const recent = orders.filter(
    (order) => !order.cancelled && Date.parse(order.created) >= since,
  );
  const sum = (key: "total" | "saved") =>
    recent.reduce((total, order) => total + order[key], 0);
  return (
    <Container className="w-full" mt="5">
      <PageHeading title={sk ? "Objednávky" : "Orders"}>
        <Action kind="main" asChild>
          <Link href="/order">{sk ? "Nová objednávka" : "New order"}</Link>
        </Action>
      </PageHeading>
      {orders.length > 0 && (
        <Stats
          items={[
            {
              label: sk ? "Objednané tento mesiac" : "Ordered this month",
              value: money(sum("total"), locale),
            },
            {
              label: sk ? "Ušetrené tento mesiac" : "Saved this month",
              value: money(sum("saved"), locale),
              hint: sk ? "vďaka vašim cenám" : "thanks to your prices",
            },
            {
              label: sk ? "Na ceste" : "On the way",
              value: orders.filter(
                (order) => !order.cancelled && order.status === "delivery",
              ).length,
            },
          ]}
        />
      )}
      <Card className="my-5" title={sk ? "Vaše objednávky" : "Your orders"}>
        {orders.length ? (
          <StudioOrders orders={orders} locale={locale} />
        ) : (
          <p>
            {sk
              ? "Zatiaľ ste nič neobjednali. Tlač objednáte aj z galérie."
              : "No orders yet. You can also order prints from a gallery."}
          </p>
        )}
      </Card>
    </Container>
  );
}

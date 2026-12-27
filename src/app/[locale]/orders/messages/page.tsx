import { Container } from "@radix-ui/themes";
import { getLocale } from "next-intl/server";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import getDb from "@/db";
import type { Locales } from "@/i18n/locales";
import { getPathname } from "@/i18n/routing";
import { lookup } from "@/shop/order-lookup";
import { messageHistory } from "@/shop/message-history";
import { pendingMail } from "@/shop/outbox";
import PendingMail from "../[id]/pending-mail";
import StaffHeading from "../heading";
import { staff } from "../labels";
import Mailbox from "./mailbox";

export default async function Messages({
  searchParams,
}: {
  searchParams: Promise<{ order?: string }>;
}) {
  const locale = (await getLocale()) as Locales;
  if ((await auth())?.user.role !== "admin") {
    const path = getPathname({ locale, href: "/orders/messages" });
    redirect(`/${locale}/auth?` + new URLSearchParams({ redirect: path }));
  }
  const sk = locale === "sk";
  const { order } = await searchParams;
  const query =
    typeof order === "string" && /^\d{1,10}$/.test(order) ? "#" + order : "";
  const db = getDb().$client;
  const [matches, items, waiting] = await Promise.all([
    lookup(db, query),
    messageHistory(db, query),
    db
      .prepare(
        "SELECT id,recipient,subject FROM directMail WHERE sent IS NULL ORDER BY created LIMIT 10",
      )
      .all<{ id: string; recipient: string; subject: string }>(),
  ]);
  const pending = await Promise.all(
    waiting.results.map(async (row) => ({
      ...row,
      mail: await pendingMail(db, row.id),
    })),
  );
  return (
    <Container className="w-full" size="2" mt="5">
      <StaffHeading
        back={{ href: "/orders", label: staff[locale].title }}
        title={sk ? "Správy" : "Messages"}
      />
      <Mailbox
        locale={locale}
        query={query}
        items={items}
        matches={matches}
        preview={process.env.PIXEA_ENVIRONMENT === "preview"}
      >
        {pending.map(({ id, recipient, subject, mail }) => (
          <section
            key={id}
            className="mt-4 space-y-2 border-b border-gray-6 pb-4 [overflow-wrap:anywhere]"
          >
            <p className="font-semibold">
              {subject} · {recipient}
            </p>
            <PendingMail id={id} pending={mail} sk={sk} />
          </section>
        ))}
      </Mailbox>
    </Container>
  );
}

import { can } from "@/lib/acl";
import { Inbox, Thread } from "./inbox";
import { Link } from "@/i18n/navigation";
import { inboxEnabled } from "@/shop/support-mail";
import { Button, Container } from "@radix-ui/themes";
import { PencilSquareIcon } from "@heroicons/react/24/outline";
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
import { staff } from "@/shop/staff-labels";
import Mailbox from "./mailbox";

export default async function Messages({
  searchParams,
}: {
  searchParams: Promise<{
    order?: string;
    thread?: string;
    sent?: string;
    page?: string;
    write?: string;
  }>;
}) {
  const locale = (await getLocale()) as Locales;
  if (!can((await auth())?.user, "backOffice")) {
    const path = getPathname({ locale, href: "/orders/messages" });
    redirect(`/${locale}/auth?` + new URLSearchParams({ redirect: path }));
  }
  const sk = locale === "sk";
  const { order, thread, sent, page, write } = await searchParams;
  const query =
    typeof order === "string" && /^\d{1,10}$/.test(order) ? "#" + order : "";
  const db = getDb().$client;
  const enabled = inboxEnabled();
  const incoming = enabled && !query && sent !== "1" && write !== "1";
  const count = enabled
    ? await db
        .prepare(
          "SELECT count(DISTINCT coalesce(threadId,id)) n FROM supportMessage WHERE reviewed IS NULL",
        )
        .first<number>("n")
    : 0;
  const current = "border-b-2 border-blue-9 text-blue-11";
  const header = (
    <>
      <StaffHeading
        back={{ href: "/orders", label: staff[locale].title }}
        title={sk ? "Správy" : "Messages"}
      >
        {incoming && !thread && (
          <Button size="3" asChild>
            <Link
              prefetch={false}
              href={{ pathname: "/orders/messages", query: { write: "1" } }}
            >
              <PencilSquareIcon className="size-5" />
              {sk ? "Nová správa" : "New message"}
            </Link>
          </Button>
        )}
      </StaffHeading>
      {enabled && (
        <nav
          aria-label={sk ? "Správy" : "Messages"}
          className="mt-4 flex gap-6 border-b border-gray-6 font-medium text-gray-11 [&_a]:py-3"
        >
          <Link
            prefetch={false}
            href="/orders/messages"
            className={incoming ? current : undefined}
            aria-current={incoming ? "page" : undefined}
          >
            {sk ? "Doručené" : "Inbox"}
            {count ? " · " + count : ""}
          </Link>
          <Link
            prefetch={false}
            href={{ pathname: "/orders/messages", query: { sent: "1" } }}
            className={!incoming ? current : undefined}
            aria-current={!incoming ? "page" : undefined}
          >
            {sk ? "Odoslané" : "Sent"}
          </Link>
        </nav>
      )}
    </>
  );
  if (incoming)
    return (
      <Container className="w-full" mt="5">
        {header}
        {typeof thread === "string" ? (
          <Thread locale={locale} id={thread} />
        ) : (
          <Inbox
            locale={locale}
            page={page && /^\d{1,5}$/.test(page) ? Number(page) : 0}
          />
        )}
      </Container>
    );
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
    <Container className="w-full" mt="5">
      {header}
      <Mailbox
        write={write === "1"}
        tabbed={enabled}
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

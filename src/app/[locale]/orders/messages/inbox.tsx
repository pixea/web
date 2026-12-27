import { Button } from "@radix-ui/themes";
import { notFound } from "next/navigation";
import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import getDb from "@/db";
import type { Locales } from "@/i18n/locales";
import { Link } from "@/i18n/navigation";
import {
  canReply,
  inboxEnabled,
  markHandled,
  replyMetadata,
} from "@/shop/support-mail";
import { pendingMail } from "@/shop/outbox";
import PendingMail from "../[id]/pending-mail";
import { Compose } from "./mailbox";

async function resolve(id: string) {
  "use server";
  if (!inboxEnabled() || (await auth())?.user.role !== "admin") return;
  await markHandled(getDb().$client, id).run();
  revalidatePath("/[locale]/orders", "layout");
}

function timestamp(locale: Locales, value: string) {
  return (
    <time className="shrink-0 text-xs text-gray-11" dateTime={value}>
      {new Intl.DateTimeFormat(locale, {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "Europe/Bratislava",
      }).format(new Date(value))}
    </time>
  );
}

const path = "/orders/messages";
export async function Inbox({
  locale,
  page,
}: {
  locale: Locales;
  page: number;
}) {
  const sk = locale === "sk";
  const { results } = await getDb()
    .$client.prepare(
      `SELECT t.id,t.contact,t.subject,m.id message,m.created,m.reviewed,substr(m.body,1,160) preview
    FROM supportMessage m LEFT JOIN supportThread t ON t.id=m.threadId
    WHERE m.threadId IS NULL OR m.rowid=(SELECT x.rowid FROM supportMessage x WHERE x.threadId=m.threadId ORDER BY x.created DESC,x.rowid DESC LIMIT 1)
    ORDER BY m.created DESC,m.rowid DESC LIMIT 21 OFFSET ?`,
    )
    .bind(page * 20)
    .all<{
      id: string | null;
      message: string;
      created: string;
      reviewed: string | null;
      contact: string;
      subject: string;
      preview: string;
    }>();
  if (!results.length)
    return (
      <p className="mt-5 text-gray-11">
        {sk ? "Žiadne prijaté správy." : "No incoming messages."}
      </p>
    );
  return (
    <>
      <ol className="divide-y divide-gray-6">
        {results.slice(0, 20).map((row) => (
          <li key={row.message}>
            {row.id ? (
              <Link
                prefetch={false}
                href={{ pathname: path, query: { thread: row.id } }}
                className="grid min-w-0 grid-cols-1 gap-1 py-4 hover:bg-blue-2"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-sm text-blue-11 [overflow-wrap:anywhere]">
                    {row.contact}
                  </span>
                  {timestamp(locale, row.created)}
                </div>
                <div className="flex items-center gap-2">
                  {!row.reviewed && (
                    <span className="size-2 shrink-0 rounded-full bg-blue-9">
                      <span className="sr-only">{sk ? "Nová" : "New"}</span>
                    </span>
                  )}
                  <span
                    className={
                      row.reviewed
                        ? "font-medium [overflow-wrap:anywhere]"
                        : "font-semibold [overflow-wrap:anywhere]"
                    }
                  >
                    {row.subject || (sk ? "Bez predmetu" : "No subject")}
                  </span>
                </div>
                <p className="truncate text-sm text-gray-11">{row.preview}</p>
              </Link>
            ) : (
              <div className="grid gap-2 py-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <strong>
                    {row.reviewed
                      ? sk
                        ? "Skontrolované"
                        : "Reviewed"
                      : sk
                        ? "Skontrolujte v Resend"
                        : "Review in Resend"}
                  </strong>
                  {timestamp(locale, row.created)}
                </div>
                <p className="text-sm text-gray-11">
                  {sk
                    ? "Celú správu vrátane odkazov a príloh nájdete v Resend podľa ID."
                    : "Use the ID in Resend to review the full message, including links and attachments."}
                </p>
                <code className="select-all text-xs break-all">
                  {row.message}
                </code>
                {!row.reviewed && (
                  <form action={resolve.bind(null, row.message)}>
                    <Button type="submit" variant="soft">
                      {sk ? "Označiť ako vybavené" : "Mark resolved"}
                    </Button>
                  </form>
                )}
              </div>
            )}
          </li>
        ))}
      </ol>
      <div className="mt-4 flex justify-between text-blue-11">
        {page > 0 && (
          <Link href={{ pathname: path, query: { page: page - 1 } }}>
            {sk ? "Predchádzajúce" : "Previous"}
          </Link>
        )}
        {results.length > 20 && (
          <Link href={{ pathname: path, query: { page: page + 1 } }}>
            {sk ? "Ďalšie" : "Next"}
          </Link>
        )}
      </div>
    </>
  );
}

type Item = {
  id: string;
  body: string;
  created: string;
  staff: number;
  pending: number;
};
export async function Thread({ locale, id }: { locale: Locales; id: string }) {
  const db = getDb().$client;
  const sk = locale === "sk";
  const root = await db
    .prepare("SELECT contact,subject FROM supportThread WHERE id=?")
    .bind(id)
    .first<{ contact: string; subject: string }>();
  if (!root) notFound();
  const { results } = await db
    .prepare(
      `SELECT id,body,created,0 staff,reviewed IS NULL pending FROM supportMessage WHERE threadId=?
    UNION ALL SELECT d.id,d.note,d.created,1,d.sent IS NULL FROM directMail d JOIN supportMessage m ON m.id=d.replyId WHERE m.threadId=?
    ORDER BY created`,
    )
    .bind(id, id)
    .all<Item>();
  const last = results.findLast((x) => !x.staff);
  if (!last) notFound();
  const reply = canReply() ? await replyMetadata(db, last.id) : null;
  const pending = results.filter((item) => item.staff && item.pending);
  const resolveButton = last.pending === 1 && (
    <form action={resolve.bind(null, last.id)}>
      <Button type="submit" variant="soft">
        {sk ? "Označiť ako vybavené" : "Mark resolved"}
      </Button>
    </form>
  );
  return (
    <section className="mt-5 space-y-4 [overflow-wrap:anywhere]">
      <div>
        <h2 className="text-xl font-semibold">
          {root.subject || (sk ? "Bez predmetu" : "No subject")}
        </h2>
        <p className="text-sm text-gray-11">{root.contact}</p>
      </div>
      <ol className="space-y-5">
        {results.map((row) => (
          <li key={row.id}>
            <div className="flex flex-wrap items-baseline gap-x-3">
              <strong className="text-sm">
                {row.staff ? "Pixea" : sk ? "Zákazník" : "Customer"}
              </strong>
              {timestamp(locale, row.created)}
            </div>
            <p className="mt-1 whitespace-pre-line">{row.body}</p>
          </li>
        ))}
      </ol>
      {pending.map(async (item) => (
        <PendingMail
          key={item.id}
          id={item.id}
          sk={sk}
          pending={await pendingMail(db, item.id)}
        />
      ))}
      {reply && !pending.length ? (
        <Compose
          locale={locale}
          id={last.id}
          email={reply.contact}
          subject={reply.subject}
        >
          {resolveButton}
        </Compose>
      ) : (
        resolveButton
      )}
    </section>
  );
}

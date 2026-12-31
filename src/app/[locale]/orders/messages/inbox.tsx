import { threadRows } from "@/shop/support-reads";
import { Button } from "@radix-ui/themes";
import { notFound } from "next/navigation";
import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import getDb from "@/db";
import type { Locales } from "@/i18n/locales";
import {
  canReply,
  inboxEnabled,
  markHandled,
  replyMetadata,
} from "@/shop/support-mail";
import { queuedMail } from "@/shop/outbox";
import PendingMail from "../[id]/pending-mail";
import Timeline from "../timeline";
import { Compose } from "./mailbox";

async function resolve(id: string) {
  "use server";
  if (!inboxEnabled() || (await auth())?.user.role !== "admin") return;
  await markHandled(getDb().$client, id).run();
  revalidatePath("/[locale]/orders", "layout");
}

export async function Thread({ locale, id }: { locale: Locales; id: string }) {
  const db = getDb().$client;
  const sk = locale === "sk";
  const data = await threadRows(id);
  if (!data) notFound();
  const { root, results } = data;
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
      <Timeline
        locale={locale}
        entries={results.map((row) => ({
          id: row.id,
          created: row.created,
          customer: Number(!row.staff),
          body: row.body,
          waiting: row.staff === 1 && row.pending === 1,
        }))}
      />
      {pending.map(async (item) => (
        <PendingMail
          key={item.id}
          id={item.id}
          locale={locale}
          items={await queuedMail(db, item.id)}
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

/** One email we wrote to someone without an order. */
export async function DirectMail({
  locale,
  id,
}: {
  locale: Locales;
  id: string;
}) {
  const sk = locale === "sk";
  const db = getDb().$client;
  const [mail, items] = await Promise.all([
    db
      .prepare(
        "SELECT recipient,subject,note,created,sent FROM directMail WHERE id=?",
      )
      .bind(id)
      .first<{
        recipient: string;
        subject: string;
        note: string;
        created: string;
        sent: string | null;
      }>(),
    queuedMail(db, id.startsWith("direct-") ? id : "direct-"),
  ]);
  if (!mail) notFound();
  return (
    <section className="mt-5 space-y-4 [overflow-wrap:anywhere]">
      <div>
        <h2 className="text-xl font-semibold">{mail.subject}</h2>
        <p className="text-sm text-gray-11">
          {sk ? "Komu" : "To"}: {mail.recipient}
        </p>
      </div>
      <Timeline
        locale={locale}
        entries={[
          {
            id,
            created: mail.sent ?? mail.created,
            customer: 0,
            body: mail.note,
            waiting: !mail.sent,
          },
        ]}
      />
      {items.length > 0 && (
        <PendingMail id={id} items={items} locale={locale} />
      )}
    </section>
  );
}

async function reviewed(id: string) {
  "use server";
  if ((await auth())?.user.role !== "admin") return;
  const db = getDb().$client;
  await db
    .prepare(
      "UPDATE orderReply SET reviewed=? WHERE id=? AND body IS NULL AND reviewed IS NULL",
    )
    .bind(new Date().toISOString(), id)
    .run();
  if (inboxEnabled()) await markHandled(db, id).run();
  revalidatePath("/[locale]/orders", "layout");
}

/** Mail we could not match or show safely. It has to be read in Resend. */
export async function Unmatched({
  locale,
  id,
}: {
  locale: Locales;
  id: string;
}) {
  const sk = locale === "sk";
  const mail = await getDb()
    .$client.prepare(
      `SELECT created,reviewed FROM orderReply WHERE id=? AND body IS NULL
      UNION ALL SELECT created,reviewed FROM supportMessage WHERE id=? AND threadId IS NULL`,
    )
    .bind(id, id)
    .first<{ created: string; reviewed: string | null }>();
  if (!mail) notFound();
  return (
    <section className="mt-5 space-y-3">
      <h2 className="text-xl font-semibold">
        {sk ? "Prijatý e-mail na kontrolu" : "Incoming email to check"}
      </h2>
      <p className="max-w-prose text-gray-11">
        {sk
          ? "Celú správu vrátane odkazov a príloh nájdete v službe Resend podľa tohto ID."
          : "Use this ID in Resend to read the full message, including links and attachments."}
      </p>
      <code className="block select-all break-all text-sm">
        {id.replace(/^resend-/, "")}
      </code>
      {mail.reviewed ? (
        <p className="font-medium">{sk ? "Vybavené" : "Resolved"}</p>
      ) : (
        <form action={reviewed.bind(null, id)}>
          <Button type="submit" size="3" variant="soft">
            {sk ? "Označiť ako vybavené" : "Mark resolved"}
          </Button>
        </form>
      )}
    </section>
  );
}

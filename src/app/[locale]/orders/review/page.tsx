import { Action, Card, PageHeading, Status } from "@/components/workspace-ui";
import { Container } from "@radix-ui/themes";
import { getLocale } from "next-intl/server";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { LiveRefresh } from "@/components/live-refresh";
import { photoUrl } from "@/shop/corrections/photo-url";
import getDb from "@/db";
import type { Locales } from "@/i18n/locales";
import { Link } from "@/i18n/navigation";
import { getPathname } from "@/i18n/routing";
import { can } from "@/lib/acl";
import { printFile } from "@/shop/archive";
import { latestReply } from "@/shop/conversation";
import { enabled, previewFile, requests } from "@/shop/corrections/records";
import { heldChange } from "@/shop/held-change";
import { sendsMail } from "@/shop/mail";
import { findOrder } from "@/shop/orders";
import { inspectPhoto, reviewQueue, sharpLimits } from "@/shop/photo-review";
import { missingPhotos } from "@/shop/print-job";
import { staff } from "@/shop/staff-labels";
import { PhotoDetails } from "../[id]/photo-details";
import Review, { type ReviewPhoto } from "./review";
import Undo from "./undo";

/** What happened to the order that was just checked. */
async function Finished({ id, sk }: { id: string; sk: boolean }) {
  const order = await findOrder(id);
  if (!order || order.cancelledAt) return null;
  const approved = order.status !== "new";
  const [latest] = approved ? [] : await requests(id);
  if (!approved && (!latest || latest.submittedAt)) return null;
  const held = approved ? await heldChange(order) : undefined;
  return (
    <Card role="status" tone="quiet" className="mt-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="min-w-0">
          <Link
            prefetch={false}
            href={{ pathname: "/orders/[id]", params: { id } }}
            className="text-link font-semibold"
          >
            {(sk ? "Objednávka #" : "Order #") + order.reference}
          </Link>{" "}
          {approved
            ? sk
              ? "je schválená."
              : "is approved."
            : sk
              ? "čaká na opravu od zákazníka. Po odpovedi sa sem vráti."
              : "waits for the customer’s correction. It comes back once they answer."}
        </p>
        {held && <Undo key={held.id} id={id} mail={held.id} sk={sk} />}
      </div>
    </Card>
  );
}

export default async function ReviewPage({
  searchParams,
}: {
  searchParams: Promise<{ order?: string; done?: string }>;
}) {
  const locale = (await getLocale()) as Locales;
  const query = await searchParams;
  const wanted = typeof query.order === "string" ? query.order : undefined;
  if (!can((await auth())?.user, "backOffice")) {
    const path = getPathname({
      locale,
      href: {
        pathname: "/orders/review",
        query: wanted ? { order: wanted } : {},
      },
    });
    redirect(`/${locale}/auth?` + new URLSearchParams({ redirect: path }));
  }
  const sk = locale === "sk";
  const t = staff[locale];
  const queue = await reviewQueue(getDb().$client);
  const index = Math.max(
    0,
    queue.findIndex(({ id }) => id === wanted),
  );
  const order = queue[index] && (await findOrder(queue[index].id));
  const title = sk ? "Kontrola fotiek" : "Photo review";
  const back = { href: "/orders", label: t.title } as const;
  const finished = typeof query.done === "string" && (
    <Finished id={query.done} sk={sk} />
  );

  if (!order)
    return (
      <Container className="w-full" mt="5">
        <LiveRefresh />
        <PageHeading back={back} title={title} />
        {finished}
        <p className="py-8 text-[var(--muted)]">
          {sk
            ? "Všetko je skontrolované. Nové objednávky sa tu objavia samy."
            : "Everything is checked. New orders show up here on their own."}
        </p>
      </Container>
    );

  const { id, snapshot } = order;
  const [history, reply] = await Promise.all([requests(id), latestReply(id)]);
  // After a correction, the customer's latest answer is what gets printed.
  const corrected = history.find((record) => record.response)?.response;
  const { lines } = corrected?.snapshot ?? snapshot;
  const missing = await missingPhotos(
    lines.flatMap((line) =>
      line.item.files.items.map(({ s3Key, size }) => ({ key: s3Key, size })),
    ),
  );
  const photos = lines.flatMap((line, i): ReviewPhoto[] => {
    const original = snapshot.lines.find(
      ({ item }) => item.id === line.item.id,
    );
    const size = line.item.size.dimensions;
    return line.item.files.items.map((file, j) => {
      const gone = missing.has(file.s3Key);
      const { fit, trimmed, concerns } = inspectPhoto(file, size, gone);
      const url = (preview: boolean) =>
        corrected
          ? photoUrl(id, previewFile(file), !preview)
          : `/api/staff/orders/${id}?line=${i}&photo=${j}` +
            (preview ? "&preview=1" : "");
      const limits = fit && sharpLimits(fit, size);
      return {
        key: `${i}.${j}`,
        target: original
          ? {
              line: line.item.id,
              photo: original.item.files.items.some(({ id }) => id === file.id)
                ? file.id
                : undefined,
            }
          : {},
        src: gone ? undefined : url(false),
        thumbnail: file.hasThumbnail && !gone ? url(true) : undefined,
        name: file.name,
        size,
        crop: file.crop,
        metadata: { width: fit?.width, height: fit?.height },
        product: [line.name[locale], ...line.options[locale]].join(", "),
        quantity: [
          line.perPhoto ? t.copies : t.units,
          printFile(line, i, j).copies,
        ],
        concerns,
        ppi: fit?.ppi,
        trimmed,
        needed: limits?.pixels,
        largest: limits?.centimetres,
        details: <PhotoDetails file={file} locale={locale} />,
      };
    });
  });
  const comments = lines.flatMap(({ item, name }) =>
    item.comment
      ? [{ id: item.id, name: name[locale], text: item.comment }]
      : [],
  );
  const next = queue.length > 1 ? queue[(index + 1) % queue.length] : undefined;
  const { checkout } = snapshot;
  return (
    <Container className="w-full" mt="5">
      <PageHeading
        back={back}
        title={title}
        status={
          <Status>
            {sk
              ? `Objednávka ${index + 1} z ${queue.length}`
              : `Order ${index + 1} of ${queue.length}`}
          </Status>
        }
        lead={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Link
              prefetch={false}
              href={{ pathname: "/orders/[id]", params: { id } }}
              className="text-link"
            >
              {(sk ? "Objednávka #" : "Order #") + order.reference}
            </Link>
            <time dateTime={order.created}>
              {new Intl.DateTimeFormat(locale, {
                dateStyle: "medium",
                timeStyle: "short",
                timeZone: "Europe/Bratislava",
              }).format(new Date(order.created))}
            </time>
            <span className="[overflow-wrap:anywhere]">
              {checkout.recipient || order.email}
            </span>
            {checkout.payment === "transfer" && !order.paid && (
              <Status tone="warn">{t.waiting}</Status>
            )}
          </span>
        }
      >
        {next && (
          <Action asChild>
            <Link
              prefetch={false}
              href={{ pathname: "/orders/review", query: { order: next.id } }}
            >
              {sk ? "Preskočiť" : "Skip"}
            </Link>
          </Action>
        )}
      </PageHeading>
      {finished}
      {(corrected || reply || comments.length > 0) && (
        <Card tone="note" className="mt-4">
          {corrected && (
            <p>
              {sk
                ? "Zákazník poslal úpravy. Vidíte už opravené fotky. "
                : "The customer sent corrections. These are the corrected photos. "}
              <Link
                prefetch={false}
                href={{ pathname: "/orders/[id]", params: { id } }}
                className="text-link"
              >
                {sk
                  ? "Skontrolovať aj cenu a doručenie"
                  : "Check the price and delivery too"}
              </Link>
            </p>
          )}
          {comments.map((comment) => (
            <div key={comment.id} className="[overflow-wrap:anywhere]">
              <strong>
                {t.comment}
                {lines.length > 1 && " · " + comment.name}
              </strong>
              <p className="whitespace-pre-wrap">{comment.text}</p>
            </div>
          ))}
          {reply && (
            <p>
              {sk
                ? "Zákazník čaká na odpoveď. "
                : "The customer is waiting for a reply. "}
              <Link
                prefetch={false}
                href={{ pathname: "/orders/messages", query: { ticket: id } }}
                className="text-link"
              >
                {sk ? "Otvoriť správy" : "Open messages"}
              </Link>
            </p>
          )}
        </Card>
      )}
      <Review
        key={[id, order.revision, history[0]?.version].join()}
        orderId={id}
        reference={order.reference}
        revision={order.revision}
        version={history[0]?.version ?? 0}
        next={next?.id}
        photos={photos}
        canRequest={enabled()}
        sends={sendsMail()}
        customerLocale={snapshot.locale}
        locale={locale}
      />
    </Container>
  );
}

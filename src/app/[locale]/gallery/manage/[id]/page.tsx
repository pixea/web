import { Container, TextField } from "@radix-ui/themes";
import { getLocale } from "next-intl/server";
import Image from "next/image";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { FieldLabel } from "@/components/field-label";
import { TimeAgo } from "@/components/time-ago";
import { Action, Card, PageHeading, Status } from "@/components/workspace-ui";
import getDb from "@/db";
import { getPhotos } from "@/utils/s3";
import { Link } from "@/i18n/navigation";
import { getPathname } from "@/i18n/routing";
import type { Locales } from "@/i18n/locales";
import { money } from "@/shop/copy";
import { deadlineLabel } from "@/studios/deadline";
import { capacity, markedKey } from "@/studios/delivery";
import { studioOrders } from "@/studios/orders";
import { studioPrices } from "@/studios/prices";
import { readSelections } from "@/studios/selections";
import {
  invitation,
  managedGallery,
  managedPhotos,
  site,
} from "@/studios/server";
import { manage } from "../../actions";
import Confirm from "./confirm";
import CopyLink from "./copy";
import { Client, Permissions } from "./details";
import Photos from "./photos";
import type { Printable } from "./prints";
import StudioOrders from "../../../studio/orders/list";
import ClientSelection from "./selection";
import Upload from "./upload";

const tabs = ["photos", "selection", "sharing", "orders"] as const;

/** What can be printed, at the lowest price this photographer pays. */
async function printable(locale: Locales, owner: string) {
  const products = await studioPrices(getDb().$client, owner, locale);
  return products.map(({ id, name, updated, min, max, sizes }): Printable => ({
    id,
    name,
    updated,
    min,
    max,
    from: sizes.length
      ? money(Math.min(...sizes.map(({ own }) => own)), locale)
      : null,
  }));
}

export default async function Manager({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const { id } = await params;
  const current = await managedGallery(id);
  if (!current) notFound();
  const { gallery, owner } = current;
  const key = invitation(gallery);
  const locale = (await getLocale()) as Locales;
  const sk = locale === "sk";
  const wanted = (await searchParams).tab;
  const tab = tabs.find((name) => name === wanted) ?? "photos";
  const deadline = deadlineLabel(gallery.expiresAt, locale);
  const { rows, photos, pending } = await managedPhotos(id);
  const originals = photos.map(({ id, name, size, section }) => ({
    id,
    name,
    size,
    section,
  }));
  const [selections, products, orders] = await Promise.all([
    readSelections(
      getDb().$client,
      id,
      new Set(photos.map((photo) => photo.id)),
    ),
    tab === "sharing" || tab === "orders"
      ? []
      : printable(locale, owner.userId),
    studioOrders(getDb().$client, owner.userId, id),
  ]);
  const change = manage.bind(null, id, gallery.revision);
  const link =
    key &&
    (await site()).protocol +
      gallery.host +
      getPathname({ locale, href: "/gallery" }) +
      "#" +
      id +
      "." +
      key;
  const fresh = selections.filter(({ seen }) => !seen).length;
  const names = {
    photos: (sk ? "Fotky " : "Photos ") + photos.length,
    selection:
      (sk ? "Výber klienta" : "Client’s selection") +
      (fresh ? " " + fresh : ""),
    sharing: sk ? "Zdieľanie" : "Sharing",
    orders:
      (sk ? "Objednávky" : "Orders") +
      (orders.length ? " " + orders.length : ""),
  };
  const marked =
    gallery.watermark && tab === "sharing"
      ? new Set(
          (await getPhotos().list({ prefix: markedKey(id, "") })).objects.map(
            ({ key }) => key,
          ),
        )
      : undefined;
  const unmarked = marked
    ? photos
        .filter((photo) => !marked.has(markedKey(id, photo.id)))
        .map((photo) => photo.id)
    : [];
  const studio = owner.name?.trim() || (sk ? "Náhľad" : "Preview");
  const details = {
    client: gallery.client ?? "",
    clientEmail: gallery.clientEmail ?? "",
    remind: gallery.remind,
    agreed: gallery.agreed,
    note: gallery.note ?? "",
    allowDownload: gallery.allowDownload,
    allowPrint: gallery.allowPrint,
    watermark: gallery.watermark,
  };
  const steps = [
    [sk ? "Galéria otvorená" : "Gallery opened", gallery.opened],
    [sk ? "Výber odoslaný" : "Selection sent", selections[0]?.sent ?? null],
    [sk ? "Fotky stiahnuté" : "Photos downloaded", gallery.downloaded],
  ] as const;
  const share = !key && photos.length > 0 && !pending.length && (
    <form action={change}>
      <Action kind="main" name="operation" value="share" type="submit">
        {sk ? "Vytvoriť odkaz" : "Create private link"}
      </Action>
    </form>
  );
  return (
    <Container className="mt-5 w-full">
      <PageHeading
        back={{
          href: "/gallery/manage",
          label: sk ? "Moje galérie" : "My galleries",
        }}
        title={gallery.title}
        status={
          <Status tone={key ? "ok" : "quiet"}>
            {key ? (sk ? "Zdieľaná" : "Shared") : sk ? "Súkromná" : "Private"} ·{" "}
            {photos.length} / {capacity}
          </Status>
        }
        lead={gallery.client}
      >
        {share}
      </PageHeading>
      <nav className="tabs mt-4" aria-label={sk ? "Galéria" : "Gallery"}>
        {tabs.map((name) => (
          <Link
            key={name}
            prefetch={false}
            aria-current={name === tab ? "page" : undefined}
            href={{
              pathname: "/gallery/manage/[id]",
              params: { id },
              query: name === "photos" ? {} : { tab: name },
            }}
          >
            {names[name]}
          </Link>
        ))}
      </nav>
      <div className="my-5 grid gap-5">
        {tab === "photos" && (
          <>
            <section className="card">
              <Upload
                id={id}
                remaining={capacity - rows.length}
                first={!photos.length}
                known={rows.map(({ name, size }) => name + "/" + size)}
                watermark={gallery.watermark ? studio : null}
                pending={pending.map((photo) => photo.id)}
                sk={sk}
              />
              {!!pending.length && (
                <div>
                  <p>{sk ? "Nedokončené nahrávania" : "Unfinished uploads"}</p>
                  {pending.map((photo) => (
                    <form
                      action={change}
                      key={photo.id}
                      className="mt-2 flex flex-wrap items-center justify-between gap-3"
                    >
                      <input type="hidden" name="photo" value={photo.id} />
                      <span className="break-all text-sm">{photo.name}</span>
                      <Action kind="danger" name="operation" value="remove">
                        {sk ? "Zrušiť" : "Cancel"}
                      </Action>
                    </form>
                  ))}
                </div>
              )}
              {key && (
                <p className="text-sm text-[var(--muted)]">
                  {sk
                    ? "Galéria je zdieľaná. Nové fotky klient uvidí hneď, na konci galérie. Odobrať sa dajú až po ukončení zdieľania."
                    : "The gallery is shared. Clients see new photos right away, at the end. To remove photos, stop sharing first."}
                </p>
              )}
            </section>
            {photos.length > 0 && (
              <Photos
                id={id}
                revision={gallery.revision}
                photos={originals}
                cover={gallery.coverId ?? photos[0]?.id}
                picked={selections.flatMap((selection) =>
                  selection.photos.map((photo) => photo.id),
                )}
                shared={!!key}
                products={products}
                sk={sk}
              />
            )}
          </>
        )}
        {tab === "selection" &&
          (selections.length ? (
            selections.map((selection) => (
              <ClientSelection
                key={selection.id}
                id={id}
                revision={gallery.revision}
                client={gallery.client}
                selection={selection}
                photos={originals}
                products={products}
                agreed={gallery.agreed}
                sk={sk}
              />
            ))
          ) : (
            <Card
              tone="quiet"
              title={sk ? "Zatiaľ žiadny výber" : "No selection yet"}
            >
              <p>
                {sk
                  ? "Klient si v galérii označí fotky srdcom, pripíše poznámky a výber vám odošle. Objaví sa tu."
                  : "Clients mark photos with a heart, add notes and send you the selection. It appears here."}
              </p>
            </Card>
          ))}
        {tab === "orders" && (
          <Card title={sk ? "Vaše objednávky" : "Your orders"}>
            {orders.length ? (
              <StudioOrders orders={orders} locale={locale} />
            ) : (
              <p>
                {sk
                  ? "Z tejto galérie ste ešte nič neobjednali. Vyberte fotky a objednajte ich tlač."
                  : "You haven’t ordered from this gallery yet. Tick photos and order prints."}
              </p>
            )}
          </Card>
        )}
        {tab === "sharing" && (
          <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
            <div className="grid min-w-0 gap-5">
              {link ? (
                <section className="card">
                  <CopyLink
                    sk={sk}
                    deadline={deadline}
                    link={link}
                    title={gallery.title}
                    email={gallery.clientEmail}
                    signature={owner.signature}
                    agreed={gallery.agreed}
                  />
                  <details>
                    <summary className="disclose btn btn-quiet">
                      {sk ? "QR kód na kartičku" : "QR code for a card"}
                    </summary>
                    <Image
                      unoptimized
                      src={await QRCode.toDataURL(link, { width: 480 })}
                      width={200}
                      height={200}
                      alt={
                        sk
                          ? "QR kód s odkazom na galériu"
                          : "QR code of the link"
                      }
                      className="mt-3 rounded-lg"
                    />
                  </details>
                  <p className="text-sm text-[var(--muted)]">
                    {sk
                      ? "Galériu uvidí každý, kto má odkaz."
                      : "Anyone with the link can see the gallery."}
                  </p>
                  <form
                    action={change}
                    id="stop-sharing"
                    className="flex justify-end"
                  >
                    <Confirm sk={sk} />
                  </form>
                </section>
              ) : (
                <Card
                  tone="quiet"
                  title={sk ? "Galériu vidíte iba vy" : "Only you can see this"}
                >
                  <p>
                    {photos.length
                      ? sk
                        ? "Keď vytvoríte odkaz, pošlete ho klientovi."
                        : "Create a link and send it to your client."
                      : sk
                        ? "Najprv pridajte fotky, potom vytvoríte odkaz."
                        : "Add photos first, then create a link."}
                  </p>
                </Card>
              )}
              {link && (
                <Card
                  tone="quiet"
                  title={sk ? "Čo klient urobil" : "What the client did"}
                >
                  <dl>
                    {steps.map(([label, at]) => (
                      <div
                        key={label}
                        className="flex flex-wrap justify-between gap-x-4 border-t border-[var(--line)] py-2.5"
                      >
                        <dt className="font-medium">{label}</dt>
                        <dd className="text-[var(--muted)]">
                          {at ? (
                            <TimeAgo date={new Date(at).toISOString()} />
                          ) : sk ? (
                            "zatiaľ nie"
                          ) : (
                            "not yet"
                          )}
                        </dd>
                      </div>
                    ))}
                  </dl>
                  <p className="text-sm text-[var(--muted)]">
                    {sk
                      ? "Prvé otvorenie a stiahnutie cez tento odkaz. Môže to byť ktokoľvek, kto ho má."
                      : "The first opening and download with this link, by anyone who has it."}
                  </p>
                </Card>
              )}
            </div>
            <div className="grid min-w-0 gap-5">
              <Client id={id} sk={sk} value={details} />
              <Permissions
                key={String(!!gallery.password) + gallery.watermark}
                id={id}
                sk={sk}
                value={details}
                photos={photos.map((photo) => photo.id)}
                unmarked={unmarked}
                studio={studio}
                hasPassword={!!gallery.password}
              />
              <Card title={sk ? "Platnosť" : "Validity"}>
                {gallery.expiresAt ? (
                  <form action={change} className="grid gap-3">
                    <time dateTime={new Date(gallery.expiresAt).toISOString()}>
                      {deadline}
                    </time>
                    <input
                      type="hidden"
                      name="deadline"
                      value={gallery.expiresAt}
                    />
                    <div className="flex flex-wrap items-end justify-between gap-3">
                      <label className="grid gap-1.5 font-medium">
                        <FieldLabel required>
                          {sk ? "Pridať dni" : "Add days"}
                        </FieldLabel>
                        <TextField.Root
                          size="3"
                          className="w-24"
                          name="extra"
                          type="number"
                          min="1"
                          max="365"
                          defaultValue="30"
                          required
                        />
                      </label>
                      <Action name="operation" value="extend">
                        {sk ? "Predĺžiť" : "Extend"}
                      </Action>
                    </div>
                  </form>
                ) : (
                  <p>
                    {sk
                      ? `${gallery.retentionDays} dní od prvého zdieľania`
                      : `${gallery.retentionDays} days from the first share`}
                  </p>
                )}
              </Card>
              {!key && (
                <form className="card" action={change}>
                  <h2>{sk ? "Názov galérie" : "Gallery title"}</h2>
                  <TextField.Root
                    size="3"
                    name="title"
                    aria-label={sk ? "Názov" : "Title"}
                    defaultValue={gallery.title}
                    maxLength={100}
                    required
                  />
                  <div className="flex justify-end">
                    <Action type="submit" name="operation" value="rename">
                      {sk ? "Premenovať" : "Rename"}
                    </Action>
                  </div>
                </form>
              )}
            </div>
          </div>
        )}
      </div>
    </Container>
  );
}

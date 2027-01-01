import { currentRate } from "@/studios/rates";
import { FieldLabel } from "@/components/field-label";
import { Button, Container, Heading, TextField } from "@radix-ui/themes";
import { getLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import Image from "next/image";
import { Link } from "@/i18n/navigation";
import { getPathname } from "@/i18n/routing";
import type { Locales } from "@/i18n/locales";
import { capacity } from "@/studios/delivery";
import {
  managedPhotos,
  invitation,
  managedGallery,
  site,
} from "@/studios/server";
import { manage } from "../../actions";
import { deadlineLabel } from "@/studios/deadline";
import Confirm from "./confirm";
import CopyLink from "./copy";
import Upload from "./upload";

export default async function Manager({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const current = await managedGallery(id);
  if (!current) notFound();
  const { gallery } = current;
  const key = invitation(gallery);
  const rate = key ? await currentRate(gallery.photographerId) : null;
  const locale = (await getLocale()) as Locales;
  const sk = locale === "sk";
  const deadline = deadlineLabel(gallery.expiresAt, locale);
  const { rows, photos: sources, pending, edits } = await managedPhotos(id);
  const proof = gallery.delivery === "selection";
  const delivered = gallery.delivery === "delivered";
  const picks = new Set(gallery.selection);
  const photos = delivered
    ? edits.filter((edit) => edit.ready)
    : picks.size
      ? sources.filter((photo) => picks.has(photo.id))
      : sources;
  const complete = edits.filter((edit) => edit.ready).length;
  const change = manage.bind(null, id, gallery.revision);
  return (
    <Container className="w-full mt-5">
      <Link
        href="/gallery/manage"
        className="text-sm text-blue-11 hover:underline"
      >
        ← {sk ? "Moje galérie" : "My galleries"}
      </Link>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <Heading as="h1" size="7">
          {gallery.title}
        </Heading>
        <span className="text-sm text-gray-11">
          {key ? (sk ? "Zdieľaná" : "Shared") : sk ? "Súkromná" : "Private"} ·{" "}
          {photos.length} / {capacity}
        </span>
      </div>
      {gallery.expiresAt ? (
        <form
          action={change}
          className="flex flex-wrap items-center gap-x-6 gap-y-2 mt-3 text-sm"
        >
          <time
            className="text-gray-11"
            dateTime={new Date(gallery.expiresAt).toISOString()}
          >
            {deadline}
          </time>
          <input type="hidden" name="deadline" value={gallery.expiresAt} />
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2">
              <FieldLabel required>{sk ? "Pridať dni" : "Add days"}</FieldLabel>
              <TextField.Root
                className="w-20"
                name="extra"
                type="number"
                min="1"
                max="365"
                defaultValue="30"
                required
              />
            </label>
            <Button name="operation" value="extend" variant="soft">
              {sk ? "Predĺžiť" : "Extend"}
            </Button>
          </div>
        </form>
      ) : (
        <p className="mt-2 text-sm text-gray-11">
          {sk ? "Počet dní od prvého zdieľania" : "Days from first share"} ·{" "}
          {gallery.retentionDays}
        </p>
      )}
      {!key && (
        <details className="mt-2">
          <summary className="cursor-pointer py-1 text-sm text-blue-11">
            {sk ? "Premenovať" : "Rename"}
          </summary>
          <form className="mt-2 flex items-end gap-2" action={change}>
            <label className="grid gap-1 text-sm font-medium">
              <FieldLabel required>{sk ? "Názov" : "Title"}</FieldLabel>
              <TextField.Root
                name="title"
                aria-label={sk ? "Názov" : "Title"}
                defaultValue={gallery.title}
                maxLength={100}
                required
              />
            </label>
            <Button type="submit" name="operation" value="rename">
              {sk ? "Uložiť" : "Save"}
            </Button>
          </form>
        </details>
      )}
      <section className="my-5 border-y border-gray-6 py-5">
        {key ? (
          <>
            <p className="mb-3 text-sm text-blue-11 font-medium">
              {proof
                ? picks.size
                  ? sk
                    ? "Výber prijatý"
                    : "Selection received"
                  : sk
                    ? "Čakáte na výber klienta"
                    : "Waiting for the client's selection"
                : delivered
                  ? sk
                    ? "Upravené zábery odovzdané"
                    : "Edited shots delivered"
                  : sk
                    ? "Zábery na bezplatné stiahnutie"
                    : "Free downloads"}
            </p>
            <CopyLink
              key={gallery.delivery + (rate?.revision ?? "")}
              percent={rate?.mode === "client" ? rate.percent : undefined}
              proof={proof}
              sk={sk}
              deadline={deadline}
              link={
                (await site()).protocol +
                gallery.host +
                getPathname({ locale, href: "/gallery" }) +
                "#" +
                id +
                "." +
                key
              }
            />
            <form action={change} id="stop-sharing" className="mt-4">
              <Confirm sk={sk} form="stop-sharing" />
            </form>
          </>
        ) : (
          <>
            <div className="flex flex-wrap justify-between items-start gap-4">
              {!picks.size && (
                <Upload
                  id={id}
                  remaining={capacity - rows.length}
                  pending={pending.map((photo) => photo.id)}
                  sk={sk}
                />
              )}
              {!!photos.length && !pending.length && (
                <form action={change} className="max-w-2xl">
                  {!gallery.expiresAt && (
                    <fieldset className="mb-4">
                      <legend className="mb-2 font-semibold">
                        {sk
                          ? "Čo klient dostane?"
                          : "What will your client receive?"}
                      </legend>
                      <div className="grid gap-3 sm:grid-cols-2">
                        {[
                          [
                            "free",
                            sk ? "Hotové zábery" : "Finished shots",
                            sk
                              ? "Klient si môže všetky zábery bezplatne stiahnuť alebo objednať tlač."
                              : "Clients can download all shots for free or order prints.",
                          ],
                          [
                            "selection",
                            sk ? "Výber na spracovanie" : "Choose for editing",
                            sk
                              ? "Klient uvidí len zmenšené zábery s vodoznakom. Pošle vám jeden výber. Na tom istom odkaze mu potom odovzdáte upravené zábery."
                              : "Show small watermarked proofs. Your client submits one selection. Deliver the edited shots on this same link.",
                          ],
                        ].map(([value, label, hint]) => (
                          <label
                            key={value}
                            className="flex items-start gap-3 cursor-pointer rounded-xl border border-gray-6 p-4 has-[:checked]:border-blue-9 has-[:checked]:bg-blue-2"
                          >
                            <input
                              type="radio"
                              name="delivery"
                              value={value}
                              defaultChecked={value === "free"}
                              className="mt-1 accent-blue-9"
                            />
                            <span>
                              <strong>{label}</strong>
                              <span className="block text-sm mt-1 text-gray-11">
                                {hint}
                              </span>
                            </span>
                          </label>
                        ))}
                      </div>
                    </fieldset>
                  )}
                  <Button size="3" name="operation" value="share" type="submit">
                    {sk ? "Vytvoriť odkaz" : "Create private link"}
                  </Button>
                </form>
              )}
            </div>
            {!!pending.length && (
              <div className="mt-4">
                <p>{sk ? "Nedokončené nahrávania" : "Unfinished uploads"}</p>
                {pending.map((photo) => (
                  <form
                    action={change}
                    key={photo.id}
                    className="mt-2 flex items-center gap-3"
                  >
                    <input type="hidden" name="photo" value={photo.id} />
                    <span className="break-all text-sm">{photo.name}</span>
                    <Button
                      size="1"
                      variant="soft"
                      name="operation"
                      value="remove"
                      color="red"
                    >
                      {sk ? "Zrušiť" : "Cancel"}
                    </Button>
                  </form>
                ))}
              </div>
            )}
          </>
        )}
      </section>
      {proof && !!picks.size && (
        <div className="flex items-center justify-between flex-wrap gap-4 mb-5 rounded-xl bg-blue-2 p-5">
          <div>
            <h2>
              {sk ? "Výber klienta" : "Client selection"} · {complete} /{" "}
              {photos.length}
            </h2>
            <p className="text-sm text-gray-11 mt-1">
              {sk
                ? "Ku každému záberu nahrajte jeho finálnu verziu. Po odovzdaní sa na odkaze zobrazia len tieto úpravy."
                : "Upload each finished shot. After delivery, only these edits appear on the private link."}
            </p>
          </div>
          {key && (
            <form action={change}>
              <Button
                name="operation"
                value="deliver"
                disabled={!photos.length || complete !== picks.size}
              >
                {sk ? "Odovzdať upravené zábery" : "Deliver edited shots"}
              </Button>
            </form>
          )}
        </div>
      )}
      <ul className="grid gap-x-4 gap-y-7 sm:grid-cols-2 md:grid-cols-3">
        {photos.map((photo, i) => {
          const edit = edits.find((row) => row.sourceId === photo.id);
          const cover = photo.id === (gallery.coverId ?? photos[0]?.id);
          return (
            <li key={photo.id} className="min-w-0">
              <Image
                unoptimized
                width={640}
                height={480}
                src={`/api/gallery/${id}?owner=1&preview=1&photo=${photo.id}&v=${gallery.revision}`}
                alt={photo.name}
                className={`aspect-[4/3] w-full rounded-2 bg-gray-2 object-contain ${cover ? "ring-2 ring-blue-9 ring-offset-2 ring-offset-gray-1" : ""}`}
              />
              <p className="mt-2 truncate text-sm">
                {i + 1}. {photo.name}
              </p>
              {proof && picks.size > 0 && (
                <div className="mt-2 space-y-3">
                  <a
                    className="block text-sm text-blue-11 hover:underline"
                    download
                    href={`/api/gallery/${id}?owner=1&photo=${photo.id}&v=${gallery.revision}`}
                  >
                    {sk ? "Stiahnuť záber" : "Download shot"}
                  </a>
                  {edit ? (
                    <>
                      {edit.ready && (
                        <Image
                          unoptimized
                          width={640}
                          height={480}
                          src={`/api/gallery/${id}?owner=1&preview=1&photo=${edit.id}&v=${gallery.revision}`}
                          alt={edit.name}
                          className="w-full aspect-[4/3] rounded-lg object-contain"
                        />
                      )}
                      <p className="text-sm truncate">
                        {edit.ready
                          ? sk
                            ? "Upravené"
                            : "Edited"
                          : sk
                            ? "Nedokončené"
                            : "Unfinished"}{" "}
                        · {edit.name}
                      </p>
                      {key && (
                        <form action={change}>
                          <input type="hidden" name="photo" value={edit.id} />
                          <Button
                            variant="soft"
                            color="red"
                            name="operation"
                            value="discardEdit"
                          >
                            {sk ? "Odobrať úpravu" : "Remove edit"}
                          </Button>
                        </form>
                      )}
                    </>
                  ) : (
                    key && (
                      <Upload
                        id={id}
                        sourceId={photo.id}
                        remaining={1}
                        pending={[]}
                        sk={sk}
                      />
                    )
                  )}
                </div>
              )}
              {!key && !picks.size && (
                <form
                  action={change}
                  id={"edit-" + photo.id}
                  className="mt-2 flex flex-wrap justify-between items-center gap-2"
                >
                  <input type="hidden" name="photo" value={photo.id} />
                  {cover ? (
                    <span className="text-sm font-medium text-blue-11">
                      {sk ? "Titulná fotka" : "Cover"}
                    </span>
                  ) : (
                    <Button
                      variant="soft"
                      type="submit"
                      name="operation"
                      value="cover"
                    >
                      {sk ? "Použiť ako titulnú" : "Set cover"}
                    </Button>
                  )}
                  <Confirm
                    sk={sk}
                    form={"edit-" + photo.id}
                    photo={photo.name}
                  />
                </form>
              )}
            </li>
          );
        })}
      </ul>
    </Container>
  );
}

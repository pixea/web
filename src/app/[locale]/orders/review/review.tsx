"use client";

import { Action, Card, Status } from "@/components/workspace-ui";
import { TextArea } from "@radix-ui/themes";
import {
  CheckIcon,
  ExclamationTriangleIcon,
  EnvelopeIcon,
  PhotoIcon,
} from "@heroicons/react/24/solid";
import Image from "next/image";
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import { countsChanged } from "@/components/counts-changed";
import { FieldLabel } from "@/components/field-label";
import { useToast } from "@/components/toast/toast";
import { Link, useRouter } from "@/i18n/navigation";
import type { Locales } from "@/i18n/locales";
import { requestCorrection } from "@/shop/corrections/actions";
import type { Concern } from "@/shop/photo-review";
import { update } from "@/shop/production";
import type { Crop } from "@/utils/photo-fit";
import { useDecisions, type Decision } from "./decisions";
import Viewer from "./viewer";

export type ReviewPhoto = {
  key: string;
  /** What a request to the customer points at. */
  target: { line?: string; photo?: string };
  src?: string;
  thumbnail?: string;
  name: string;
  size: number[];
  crop?: Crop;
  metadata: { width?: number; height?: number };
  product: string;
  /** What is counted and how many. */
  quantity: [string, number];
  concerns: Concern[];
  ppi?: number;
  trimmed: number;
  /** Shorter side first. */
  needed?: number[];
  largest?: number[];
  details: ReactNode;
};

const plural = (n: number, one: string, few: string, many: string) =>
  `${n} ${n === 1 ? one : n > 1 && n < 5 ? few : many}`;
const photosText = (n: number, sk: boolean) =>
  sk
    ? plural(n, "fotka", "fotky", "fotiek")
    : `${n} ${n === 1 ? "photo" : "photos"}`;

/** What we suggest to write, in the customer's language. */
function suggestion(photo: ReviewPhoto, sk: boolean) {
  const size = photo.size.map((mm) => mm / 10).join(" × ") + " cm";
  const [concern] = photo.concerns;
  if (concern === "missing")
    return sk
      ? "Fotka sa nám nenahrala správne. Nahrajte ju, prosím, znova."
      : "This photo didn’t upload properly. Please upload it again.";
  if (concern === "crop")
    return sk
      ? `Pri rozmere ${size} sa z fotky odreže ${photo.trimmed} %. Skontrolujte, prosím, výrez alebo zvoľte iný rozmer.`
      : `At ${size}, ${photo.trimmed}% of this photo is cut off. Please check the framing or choose another size.`;
  return sk
    ? `Fotka bude pri rozmere ${size} neostrá. Nahrajte, prosím, väčší originál alebo zvoľte menší rozmer.`
    : `This photo will look blurry at ${size}. Please upload a larger original or choose a smaller size.`;
}

export default function Review({
  orderId,
  reference,
  revision,
  version,
  next,
  photos,
  canRequest,
  sends,
  customerLocale,
  locale,
}: {
  orderId: string;
  reference: string;
  revision: number;
  /** Of the last request for corrections. */
  version: number;
  next?: string;
  photos: ReviewPhoto[];
  canRequest: boolean;
  sends: boolean;
  customerLocale: Locales;
  locale: Locales;
}) {
  const sk = locale === "sk";
  const router = useRouter();
  const { show } = useToast();
  const [pending, start] = useTransition();
  const [decisions, save] = useDecisions(
    `review:${orderId}:${revision}:${version}`,
  );
  const flagged = photos.filter((photo) => photo.concerns.length);
  const [filter, setFilter] = useState<"flagged" | "all">(
    flagged.length ? "flagged" : "all",
  );
  const [selected, select] = useState((flagged[0] ?? photos[0])?.key);
  const [writing, setWriting] = useState(false);
  const strip = useRef<HTMLUListElement>(null);

  const visible = filter === "flagged" ? flagged : photos;
  const photo = photos.find(({ key }) => key === selected) ?? photos[0];
  const position = visible.indexOf(photo);
  const decision: Decision | undefined = photo && decisions[photo.key];
  const open = flagged.filter(({ key }) => !decisions[key]);
  const asked = photos.filter(({ key }) => typeof decisions[key] === "string");
  const fine = photos.length - open.length - asked.length;

  function choose(key?: string) {
    if (!key) return;
    setWriting(false);
    select(key);
  }
  function move(step: number) {
    choose(visible[position + step]?.key);
  }
  function decide(value?: Decision) {
    const rest = { ...decisions };
    delete rest[photo.key];
    save(value ? { ...rest, [photo.key]: value } : rest);
    setWriting(false);
    if (!value) return;
    // On to whatever still needs a person, wherever it is in the order.
    const from = photos.indexOf(photo);
    const following = [...photos.slice(from + 1), ...photos.slice(0, from)];
    choose(
      (
        following.find(
          ({ key, concerns }) => concerns.length && !decisions[key],
        ) ?? visible[position + 1]
      )?.key,
    );
  }

  const shortcut = useEffectEvent((event: KeyboardEvent) => {
    const target = event.target as HTMLElement;
    if (
      pending ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      target.closest("input,textarea,select,[data-scroll],[role=dialog]")
    )
      return;
    const key = event.key.toLowerCase();
    if (key === "arrowright") move(1);
    else if (key === "arrowleft") move(-1);
    else if (key === "a" && !photo.concerns.includes("missing")) decide(true);
    else if (key === "o" && canRequest) setWriting(true);
    else return;
    event.preventDefault();
  });
  useEffect(() => {
    const listen = (event: KeyboardEvent) => shortcut(event);
    window.addEventListener("keydown", listen);
    return () => window.removeEventListener("keydown", listen);
  }, []);

  // Keep the chosen photo in view without moving the page itself.
  useEffect(() => {
    const list = strip.current;
    const item = list?.querySelector<HTMLElement>("[aria-current=true]");
    if (!list || !item) return;
    list.scrollTo({
      left: item.offsetLeft - (list.clientWidth - item.clientWidth) / 2,
    });
  }, [selected, filter]);

  function finish() {
    start(async () => {
      let done = false;
      try {
        if (asked.length)
          done = await requestCorrection(
            orderId,
            version,
            asked.map((item) => ({
              ...item.target,
              note:
                (item.target.photo ? "" : item.name.slice(0, 200) + ": ") +
                decisions[item.key],
            })),
          );
        else {
          const form = new FormData();
          form.set("status", "processed");
          done = await update(orderId, revision, null, form);
        }
      } catch {
        // Reported below, together with an order somebody else has changed.
      }
      if (!done) {
        show({
          type: "error",
          message: sk
            ? "Objednávka sa medzitým zmenila. Skontrolujte ju znova."
            : "The order has changed since. Check it again.",
        });
        router.refresh();
        return;
      }
      save();
      window.dispatchEvent(new Event(countsChanged));
      router.push({
        pathname: "/orders/review",
        query: { done: orderId, ...(next && { order: next }) },
      });
    });
  }

  if (!photo) return null;
  const missing = photo.concerns.includes("missing");
  const labels: Record<Concern, string> = {
    missing: sk ? "Originál chýba" : "Original missing",
    unknown: sk ? "Nepoznáme rozmer fotky" : "Photo size unknown",
    soft: sk
      ? `${photo.ppi} PPI, môže byť neostrá`
      : `${photo.ppi} PPI, may look blurry`,
    crop: sk ? `Odreže sa ${photo.trimmed} %` : `${photo.trimmed}% cut off`,
  };
  const px = (values: number[]) =>
    values.map((value) => value.toLocaleString(locale)).join(" × ") + " px";
  const cm = (values: number[]) => values.join(" × ") + " cm";

  return (
    <div className="my-5 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem] lg:grid-rows-[auto_1fr]">
      <section
        aria-label={sk ? "Fotky" : "Photos"}
        className="grid min-w-0 gap-4"
      >
        <Viewer
          key={photo.key}
          src={photo.src}
          name={photo.name}
          metadata={photo.metadata}
          crop={photo.crop}
          size={photo.size}
          sk={sk}
        />
        {photos.length > 1 && (
          <div className="grid min-w-0 gap-2">
            {flagged.length > 0 && flagged.length < photos.length && (
              <div
                role="group"
                aria-label={sk ? "Ktoré fotky" : "Which photos"}
                className="flex flex-wrap gap-1 font-medium"
              >
                {(
                  [
                    [
                      "flagged",
                      sk ? "Treba pozrieť" : "Need a look",
                      flagged.length,
                    ],
                    ["all", sk ? "Všetky" : "All", photos.length],
                  ] as const
                ).map(([key, label, count]) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={filter === key}
                    onClick={() => {
                      setFilter(key);
                      if (key === "flagged" && !flagged.includes(photo))
                        choose(flagged[0].key);
                    }}
                    className="min-h-10 rounded-lg px-3 text-[var(--muted)] hover:bg-[var(--surface)] aria-pressed:bg-[var(--tint)] aria-pressed:font-semibold aria-pressed:text-[var(--link)] [@media(pointer:coarse)]:min-h-11"
                  >
                    {label} · {count}
                  </button>
                ))}
              </div>
            )}
            <ul
              ref={strip}
              className="relative flex gap-2 overflow-x-auto p-1 pb-2"
            >
              {visible.map((item) => {
                const choice = decisions[item.key];
                const [Mark, colour, state] =
                  typeof choice === "string"
                    ? ([
                        EnvelopeIcon,
                        "bg-[var(--action)] text-[var(--on-action)]",
                        sk ? "žiadosť o opravu" : "correction requested",
                      ] as const)
                    : choice
                      ? ([
                          CheckIcon,
                          "bg-[var(--ok)] text-[var(--page)]",
                          sk ? "v poriadku" : "fine",
                        ] as const)
                      : item.concerns.length
                        ? ([
                            ExclamationTriangleIcon,
                            "bg-[var(--warn-tint)] text-[var(--warn)]",
                            sk ? "treba pozrieť" : "needs a look",
                          ] as const)
                        : [];
                return (
                  <li key={item.key} className="shrink-0">
                    <button
                      type="button"
                      aria-current={item === photo}
                      aria-label={
                        photos.indexOf(item) +
                        1 +
                        ". " +
                        item.name +
                        (state ? ", " + state : "")
                      }
                      onClick={() => choose(item.key)}
                      className="relative grid size-[4.5rem] place-items-center overflow-hidden rounded-xl bg-[var(--surface)] outline-offset-2 aria-[current=true]:ring-[3px] aria-[current=true]:ring-[var(--action)]"
                    >
                      {item.thumbnail ? (
                        <Image
                          unoptimized
                          src={item.thumbnail}
                          alt=""
                          width={72}
                          height={72}
                          className="size-full object-cover"
                        />
                      ) : (
                        <PhotoIcon
                          aria-hidden
                          className="size-6 text-[var(--muted)]"
                        />
                      )}
                      {Mark && (
                        <span
                          className={
                            "absolute bottom-1 right-1 grid size-5 place-items-center rounded-full " +
                            colour
                          }
                        >
                          <Mark aria-hidden className="size-3.5" />
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
            <p className="hidden text-sm text-[var(--muted)] [@media(pointer:fine)]:block">
              {canRequest
                ? sk
                  ? "Klávesy: šípky listujú, A je v poriadku, O žiada o opravu."
                  : "Keys: arrows browse, A means fine, O asks for a correction."
                : sk
                  ? "Klávesy: šípky listujú, A je v poriadku."
                  : "Keys: arrows browse, A means fine."}
            </p>
          </div>
        )}
      </section>

      <div className="grid min-w-0 gap-5 lg:row-span-2">
        <Card
          aria-live="polite"
          title={
            sk
              ? `Fotka ${photos.indexOf(photo) + 1} z ${photos.length}`
              : `Photo ${photos.indexOf(photo) + 1} of ${photos.length}`
          }
        >
          <div className="flex flex-wrap gap-2">
            {photo.concerns.length ? (
              photo.concerns.map((concern) => (
                <Status
                  key={concern}
                  tone={
                    concern === "soft" || concern === "missing"
                      ? "danger"
                      : "warn"
                  }
                >
                  {labels[concern]}
                </Status>
              ))
            ) : (
              <Status tone="ok">
                {sk
                  ? `${photo.ppi} PPI, dosť na ostrý výtlačok`
                  : `${photo.ppi} PPI, enough for a sharp print`}
              </Status>
            )}
          </div>
          {photo.concerns.includes("soft") && photo.needed && (
            <p>
              {sk
                ? `Na tento rozmer treba aspoň ${px(photo.needed)}.`
                : `This size needs at least ${px(photo.needed)}.`}{" "}
              {photo.largest && photo.largest[0] >= 5
                ? sk
                  ? `Ostrá bude najviac do ${cm(photo.largest)}.`
                  : `It stays sharp up to ${cm(photo.largest)}.`
                : sk
                  ? "Na tlač je príliš malá."
                  : "It is too small to print."}
            </p>
          )}
          {photo.concerns.includes("crop") && (
            <p>
              {sk
                ? "Zákazník výrez neupravil. Skontrolujte, či sa neodreže niečo dôležité."
                : "The customer left the framing as it was. Check that nothing important is cut off."}
            </p>
          )}
          <dl className="grid divide-y divide-[var(--line)] border-t border-[var(--line)]">
            {[
              [sk ? "Súbor" : "File", photo.name],
              [sk ? "Produkt" : "Product", photo.product],
              [sk ? "Rozmer" : "Size", cm(photo.size.map((mm) => mm / 10))],
              photo.quantity,
            ].map(([label, value]) => (
              <div key={label} className="flex justify-between gap-4 py-2">
                <dt className="text-[var(--muted)]">{label}</dt>
                <dd className="min-w-0 text-right font-medium [overflow-wrap:anywhere]">
                  {value}
                </dd>
              </div>
            ))}
          </dl>
          {photo.details}
        </Card>

        <Card
          tone={photo.concerns.length && !decision ? "task" : undefined}
          title={sk ? "Rozhodnutie" : "Decision"}
        >
          {writing ? (
            <form
              key={photo.key}
              className="grid gap-3"
              onSubmit={(event) => {
                event.preventDefault();
                const note = String(
                  new FormData(event.currentTarget).get("note") ?? "",
                ).trim();
                if (note) decide(note);
              }}
            >
              <label className="grid gap-1.5 font-medium">
                <FieldLabel required>
                  {sk ? "Čo má zákazník upraviť?" : "What should they change?"}
                </FieldLabel>
                <TextArea
                  autoFocus
                  required
                  size="3"
                  rows={5}
                  name="note"
                  maxLength={750}
                  defaultValue={
                    typeof decision === "string"
                      ? decision
                      : suggestion(photo, customerLocale === "sk")
                  }
                />
              </label>
              <p className="text-sm text-[var(--muted)]">
                {sk
                  ? "Zatiaľ sa nič neodošle. Žiadosť pošlete naraz za celú objednávku."
                  : "Nothing is sent yet. You send one request for the whole order."}
              </p>
              <div className="flex flex-wrap justify-end gap-3">
                <Action type="button" onClick={() => setWriting(false)}>
                  {sk ? "Zrušiť" : "Cancel"}
                </Action>
                <Action kind="main" type="submit">
                  {sk ? "Pridať do žiadosti" : "Add to request"}
                </Action>
              </div>
            </form>
          ) : decision ? (
            <>
              {decision === true ? (
                <Status tone="ok" className="justify-self-start">
                  {sk ? "Fotka je v poriadku" : "The photo is fine"}
                </Status>
              ) : (
                <>
                  <Status tone="info" className="justify-self-start">
                    {sk ? "Požiadame o opravu" : "We’ll ask for a correction"}
                  </Status>
                  <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">
                    {decision}
                  </p>
                </>
              )}
              <div className="flex flex-wrap justify-end gap-3">
                <Action
                  type="button"
                  disabled={pending}
                  onClick={() => decide()}
                >
                  {sk ? "Zmeniť rozhodnutie" : "Change decision"}
                </Action>
              </div>
            </>
          ) : (
            <div className="grid gap-2.5">
              {!missing && (
                <Action
                  kind="main"
                  type="button"
                  aria-keyshortcuts="A"
                  disabled={pending}
                  onClick={() => decide(true)}
                >
                  {sk ? "Fotka je v poriadku" : "The photo is fine"}
                </Action>
              )}
              {canRequest ? (
                <Action
                  kind={missing ? "main" : "plain"}
                  type="button"
                  aria-keyshortcuts="O"
                  disabled={pending}
                  onClick={() => setWriting(true)}
                >
                  {sk ? "Požiadať o opravu" : "Ask for a correction"}
                </Action>
              ) : (
                <Action asChild>
                  <Link
                    prefetch={false}
                    href={{
                      pathname: "/orders/messages",
                      query: { ticket: orderId },
                    }}
                  >
                    {sk ? "Napísať zákazníkovi" : "Message the customer"}
                  </Link>
                </Action>
              )}
            </div>
          )}
        </Card>
      </div>

      <Card
        tone={open.length ? undefined : "task"}
        title={
          (sk ? "Objednávka #" : "Order #") +
          reference +
          " · " +
          photosText(photos.length, sk)
        }
      >
        <ul className="divide-y divide-[var(--line)]">
          {(
            [
              [fine, "ok", sk ? "V poriadku" : "Fine"],
              [
                open.length,
                "warn",
                sk ? "Čaká na rozhodnutie" : "Waiting for a decision",
              ],
              [
                asked.length,
                "info",
                sk ? "Žiadosť o opravu" : "To be corrected",
              ],
            ] as const
          ).map(
            ([count, tone, label]) =>
              count > 0 && (
                <li
                  key={tone}
                  className="flex flex-wrap items-center justify-between gap-3 py-2.5"
                >
                  <span className="font-medium">{photosText(count, sk)}</span>
                  <Status tone={tone}>{label}</Status>
                </li>
              ),
          )}
        </ul>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="min-w-0 flex-1 basis-56 text-[var(--muted)]">
            {open.length
              ? sk
                ? "Najprv rozhodnite o každej označenej fotke."
                : "Decide about every marked photo first."
              : asked.length
                ? sk
                  ? "Objednávka počká, kým zákazník neodpovie."
                  : "The order waits until the customer answers."
                : !sends
                  ? sk
                    ? "Testovací web e-maily neposiela."
                    : "This test site doesn’t send emails."
                  : sk
                    ? "Zákazník dostane e-mail o 5 minút. Dovtedy to môžete vrátiť."
                    : "The customer gets an email in 5 minutes. You can undo it until then."}
          </p>
          <Action
            kind="main"
            type="button"
            className="ml-auto"
            loading={pending}
            disabled={open.length > 0 || writing}
            onClick={finish}
          >
            {asked.length
              ? sk
                ? "Poslať žiadosť zákazníkovi"
                : "Send request to customer"
              : sk
                ? "Schváliť a presunúť do výroby"
                : "Approve and move to production"}
          </Action>
        </div>
      </Card>
    </div>
  );
}

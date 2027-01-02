"use client";

import { AlertDialog } from "@radix-ui/themes";
import { PhotoIcon } from "@heroicons/react/24/outline";
import { useTranslations } from "next-intl";
import Image from "next/image";
import { useState, useTransition, type ComponentProps } from "react";
import { countsChanged } from "@/components/counts-changed";
import { useToast } from "@/components/toast/toast";
import { Action, Status } from "@/components/workspace-ui";
import type { Locales } from "@/i18n/locales";
import { Link, useRouter } from "@/i18n/navigation";
import { copy, money } from "@/shop/copy";
import type { ListRow } from "@/shop/order-list";
import { advanceMany } from "@/shop/production";
import { sequence } from "@/shop/sequence";
import { plural } from "@/utils/plural";

/** Each row offers the one thing that comes next. */
function nextStep(
  { id, status, cancelled, correction }: ListRow,
  sk: boolean,
): { label: string; href: ComponentProps<typeof Link>["href"] } | undefined {
  if (cancelled || correction === "waiting") return;
  switch (status) {
    case "new":
      return {
        label: sk ? "Skontrolovať" : "Check",
        href: { pathname: "/orders/review", query: { order: id } },
      };
    case "processed":
      return { label: sk ? "Vyrobiť" : "Produce", href: "/orders/production" };
    case "prepared":
      return {
        label: sk ? "Zabaliť" : "Pack",
        href: { pathname: "/orders/dispatch", query: { order: id } },
      };
  }
}

export default function OrdersTable({
  rows,
  locale,
  sends,
}: {
  rows: ListRow[];
  locale: Locales;
  /** Test sites queue emails but never send them. */
  sends: boolean;
}) {
  const sk = locale === "sk";
  const correctionLabel = useTranslations("Correction");
  const labels = copy[locale];
  const router = useRouter();
  const { show } = useToast();
  const [chosen, setChosen] = useState<string[]>([]);
  const [asking, setAsking] = useState(false);
  const [pending, start] = useTransition();
  const movable = rows.filter(
    ({ cancelled, status }) => !cancelled && status !== "delivered",
  );
  const selected = movable.filter(({ id }) => chosen.includes(id));
  const from = selected[0]?.status;
  const together = selected.every(({ status }) => status === from);
  const target = from && sequence[sequence.indexOf(from) + 1];
  const waiting =
    target === "delivered" &&
    selected.some(({ correction }) => correction === "waiting");
  const count = (n: number) =>
    sk
      ? plural(n, "objednávka", "objednávky", "objednávok")
      : plural(n, "order", "orders");
  const date = new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Bratislava",
  });
  const methods = {
    courier: sk ? "Kuriér" : "Courier",
    zbox: "Z-BOX",
    personal: sk ? "Osobný odber" : "Pickup",
  };
  const check = "size-5 shrink-0 accent-[var(--action)]";

  function move() {
    if (!target) return;
    setAsking(false);
    start(async () => {
      const moved = await advanceMany(
        selected.map(({ id, revision }) => ({ id, revision })),
        from,
        target,
      ).catch(() => 0);
      const left = selected.length - moved;
      show({
        type: left ? "error" : "success",
        message: left
          ? sk
            ? `Zmenené: ${moved} z ${selected.length}. Ostatné sa medzitým zmenili, skontrolujte ich.`
            : `Changed ${moved} of ${selected.length}. The others have changed since, check them.`
          : `${labels.status[target]}: ${count(moved)}`,
      });
      setChosen([]);
      window.dispatchEvent(new Event(countsChanged));
      router.refresh();
    });
  }

  return (
    <>
      {movable.length > 0 && (
        <div
          data-tone={selected.length ? "task" : undefined}
          className="flex min-h-14 flex-wrap items-center justify-between gap-3 rounded-xl px-3 py-1.5 data-[tone=task]:sticky data-[tone=task]:top-16 data-[tone=task]:z-[5] data-[tone=task]:bg-[var(--tint)] lg:data-[tone=task]:top-2"
        >
          <label className="flex min-h-11 items-center gap-3 font-medium">
            <input
              type="checkbox"
              className={check}
              checked={selected.length === movable.length}
              ref={(input) => {
                if (input)
                  input.indeterminate =
                    selected.length > 0 && selected.length < movable.length;
              }}
              onChange={({ target }) =>
                setChosen(target.checked ? movable.map(({ id }) => id) : [])
              }
            />
            {selected.length
              ? (sk ? "Vybrané: " : "Selected: ") + count(selected.length)
              : sk
                ? "Vybrať všetky na stránke"
                : "Select all on this page"}
          </label>
          {selected.length > 0 && (
            <div className="flex flex-wrap items-center justify-end gap-3">
              {(!together || waiting) && (
                <p className="text-sm">
                  {waiting
                    ? sk
                      ? "Niektorá čaká na opravu od zákazníka."
                      : "One is waiting for the customer’s correction."
                    : sk
                      ? "Naraz posuniete iba objednávky v rovnakom stave."
                      : "Only orders in the same status can move together."}
                </p>
              )}
              <Action type="button" onClick={() => setChosen([])}>
                {sk ? "Zrušiť výber" : "Clear"}
              </Action>
              {target && together && !waiting && (
                <Action
                  kind="main"
                  type="button"
                  loading={pending}
                  onClick={() => setAsking(true)}
                >
                  {(sk ? "Posunúť: " : "Move to: ") + labels.status[target]}
                </Action>
              )}
            </div>
          )}
        </div>
      )}
      <ol className="mb-5 border-t border-[var(--line)]">
        {rows.map((row) => {
          const { id, reference, status, cancelled, correction } = row;
          const step = nextStep(row, sk);
          const open = !cancelled && status !== "delivered";
          const size = row.size?.map((mm) => mm / 10).join(" × ");
          return (
            <li
              key={id}
              className="grid grid-cols-[auto_3.5rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 border-b border-[var(--line)] py-3 pl-3 has-[:checked]:bg-[var(--tint)] lg:grid-cols-[auto_3.5rem_minmax(0,1.3fr)_minmax(0,1.3fr)_10.5rem_8rem_5.5rem_8.5rem] lg:gap-x-4"
            >
              {open ? (
                <label className="-m-2 p-2">
                  <input
                    type="checkbox"
                    className={check + " block"}
                    aria-label={(sk ? "Vybrať " : "Select ") + "#" + reference}
                    checked={chosen.includes(id)}
                    onChange={({ target }) =>
                      setChosen((list) =>
                        target.checked
                          ? [...list, id]
                          : list.filter((item) => item !== id),
                      )
                    }
                  />
                </label>
              ) : (
                <span />
              )}
              <span className="grid size-14 place-items-center overflow-hidden rounded-lg bg-[var(--surface)] text-[var(--muted)] max-lg:row-span-2 max-lg:self-start">
                {row.photo ? (
                  <Image
                    src={`/api/staff/orders/${id}?line=0&photo=0&preview=1`}
                    alt=""
                    width={56}
                    height={56}
                    unoptimized
                    loading="lazy"
                    className="size-14 object-cover"
                  />
                ) : (
                  <PhotoIcon aria-hidden className="size-6" />
                )}
              </span>
              <div className="min-w-0">
                <Link
                  data-order
                  href={{ pathname: "/orders/[id]", params: { id } }}
                  prefetch={false}
                  className="text-link font-semibold tabular-nums"
                >
                  #{reference}
                </Link>
                <span className="block truncate">{row.name}</span>
                <time
                  className="block text-sm text-[var(--muted)]"
                  dateTime={row.created}
                >
                  {date.format(new Date(row.created))}
                </time>
              </div>
              <div className="min-w-0 max-lg:col-span-2 max-lg:col-start-3 max-lg:row-start-2">
                <span className="block [overflow-wrap:anywhere]">
                  {row.pieces > 0 && row.pieces + " × "}
                  {row.product}
                  {size && ` ${size} cm`}
                </span>
                {row.more > 0 && (
                  <span className="text-sm text-[var(--muted)]">
                    {sk
                      ? "spolu s ďalšími: " + row.more
                      : `with ${row.more} more`}
                  </span>
                )}
                <span className="block text-sm text-[var(--muted)] lg:hidden">
                  {row.delivery && methods[row.delivery]}
                </span>
              </div>
              <div className="max-lg:col-span-2 max-lg:col-start-3 max-lg:row-start-3">
                {cancelled ? (
                  <Status>{sk ? "Zrušená" : "Cancelled"}</Status>
                ) : (
                  <span className="stage" data-stage={status}>
                    {status === "prepared"
                      ? sk
                        ? "Pripravená"
                        : "Ready"
                      : labels.status[status]}
                  </span>
                )}
                {correction && (
                  <Link
                    prefetch={false}
                    href={{
                      pathname: "/orders/[id]",
                      params: { id },
                      hash: "#corrections",
                    }}
                    className="text-link block text-sm"
                  >
                    {correctionLabel(correction)}
                  </Link>
                )}
              </div>
              <div className="text-[0.9375rem] max-lg:col-start-3 max-lg:row-start-4">
                {cancelled ? null : row.paid ? (
                  <Status tone="ok">{sk ? "Zaplatené" : "Paid"}</Status>
                ) : row.payment === "collection" ? (
                  <Status>{sk ? "Dobierka" : "On delivery"}</Status>
                ) : (
                  <Status tone="warn">{sk ? "Nezaplatené" : "Not paid"}</Status>
                )}
                <span className="block text-sm text-[var(--muted)] max-lg:hidden">
                  {row.delivery && methods[row.delivery]}
                </span>
              </div>
              <strong className="whitespace-nowrap text-right tabular-nums max-lg:col-start-4 max-lg:row-start-1 max-lg:self-start">
                {money(row.total, locale)}
              </strong>
              <div className="flex justify-end max-lg:col-start-4 max-lg:row-start-4 max-lg:self-end">
                {step && (
                  <Action asChild>
                    <Link prefetch={false} href={step.href}>
                      {step.label}
                      <span className="sr-only"> #{reference}</span>
                    </Link>
                  </Action>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      <AlertDialog.Root open={asking} onOpenChange={setAsking}>
        <AlertDialog.Content maxWidth="440px">
          <AlertDialog.Title>
            {target &&
              (sk
                ? `Zmeniť stav na „${labels.status[target]}“?`
                : `Change status to “${labels.status[target]}”?`)}
          </AlertDialog.Title>
          <AlertDialog.Description>
            {count(selected.length)}.{" "}
            {sends
              ? sk
                ? "Zákazníkom pošleme e-mail o 5 minút. Dovtedy môžete zmenu vrátiť v detaile objednávky."
                : "We’ll email the customers in 5 minutes. Until then you can undo it in each order."
              : sk
                ? "Testovací web e-maily neposiela, zákazníci nič nedostanú."
                : "This test site doesn’t send emails, so the customers get nothing."}
          </AlertDialog.Description>
          <div className="mt-5 flex flex-wrap justify-end gap-3">
            <AlertDialog.Cancel>
              <Action type="button">{sk ? "Zrušiť" : "Cancel"}</Action>
            </AlertDialog.Cancel>
            <Action kind="main" type="button" onClick={move}>
              {sk ? "Zmeniť stav" : "Change status"}
            </Action>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Root>
    </>
  );
}

"use client";

import { Dialog } from "@radix-ui/themes";
import { useLocale } from "next-intl";
import { useState, useTransition, type ReactNode } from "react";
import { countsChanged } from "@/components/counts-changed";
import { FieldLabel } from "@/components/field-label";
import { useToast } from "@/components/toast/toast";
import { Action } from "@/components/workspace-ui";
import { Link, useRouter } from "@/i18n/navigation";
import type { StockChange, StockRow } from "@/shop/stock";
import { changeStockAction } from "@/shop/stock-actions";

function useChange(sk: boolean) {
  const router = useRouter();
  const { show } = useToast();
  const [pending, start] = useTransition();
  const save = (change: StockChange, message: string, done?: () => void) =>
    start(async () => {
      if (!(await changeStockAction(change).catch(() => false)))
        return show({
          type: "error",
          message: sk
            ? "Uloženie sa nepodarilo. Skontrolujte čísla a skúste to znova."
            : "Saving failed. Check the numbers and try again.",
        });
      show({ type: "success", message });
      window.dispatchEvent(new Event(countsChanged));
      done?.();
      router.refresh();
    });
  return { pending, save, show };
}

/** Reads what people type in either language. */
const read = (text: string) =>
  text.trim() ? Number(text.trim().replace(",", ".")) : NaN;
const valid = (value: number) =>
  value >= 0 && value <= 10_000_000 && Number(value.toFixed(4)) === value;

/** A count or a delivery: the whole list, and only filled rows are saved. */
export function StockForm({
  kind,
  rows,
  sk,
}: {
  kind: "count" | "delivery";
  rows: Pick<
    StockRow,
    "name" | "unit" | "remaining" | "ordered" | "unitCost"
  >[];
  sk: boolean;
}) {
  const router = useRouter();
  const locale = useLocale();
  const { pending, save } = useChange(sk);
  const [request] = useState(() => crypto.randomUUID());
  const [values, setValues] = useState<Record<number, string>>({});
  const [costs, setCosts] = useState<Record<number, string>>({});
  const [error, setError] = useState(false);
  const format = (value: number) =>
    new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(value);
  const filled = rows.flatMap((row, index) =>
    values[index]?.trim()
      ? [
          {
            name: row.name,
            unit: row.unit,
            quantity: read(values[index]),
            unitCost: costs[index]?.trim() ? read(costs[index]) : null,
          },
        ]
      : [],
  );
  const correct = filled.every(
    ({ quantity, unitCost }) =>
      valid(quantity) &&
      (kind === "count" || quantity > 0) &&
      (unitCost === null || valid(unitCost)),
  );
  return (
    <form
      noValidate
      className="card my-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (!filled.length || !correct) return setError(true);
        const back = () => router.push("/materials");
        if (kind === "count")
          save(
            {
              kind,
              request,
              items: filled.map(({ name, unit, quantity }) => ({
                name,
                unit,
                quantity,
              })),
            },
            sk ? "Inventúra je uložená" : "Count saved",
            back,
          );
        else
          save(
            { kind, request, items: filled },
            sk ? "Dodávka je pripočítaná" : "Delivery added",
            back,
          );
      }}
      onChange={() => setError(false)}
    >
      <h2>
        {kind === "count"
          ? sk
            ? "Inventúra"
            : "Stock count"
          : sk
            ? "Prijať dodávku"
            : "Receive a delivery"}
      </h2>
      <p className="text-[var(--muted)]">
        {kind === "count"
          ? sk
            ? "Zapíšte, koľko máte teraz naozaj. Prázdne riadky ostanú bez zmeny."
            : "Enter what you really have now. Empty rows stay unchanged."
          : sk
            ? "Zapíšte len to, čo prišlo. K zásobe sa to pripočíta."
            : "Enter only what arrived. It is added to the stock."}
      </p>
      <ul className="divide-y divide-[var(--line)]">
        {rows.map((row, index) => (
          <li
            key={row.name + row.unit}
            className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2 py-3"
          >
            <div className="min-w-0 flex-1 basis-52 [overflow-wrap:anywhere]">
              <p className="font-semibold">{row.name}</p>
              <p className="text-sm text-[var(--muted)]">
                {row.remaining === null
                  ? sk
                    ? "Ešte nespočítané"
                    : "Not counted yet"
                  : (sk ? "Podľa Pixey " : "According to Pixea ") +
                    `${format(row.remaining)} ${row.unit}`}
                {kind === "delivery" &&
                  row.ordered !== null &&
                  (sk ? ", objednané " : ", ordered ") +
                    `${format(row.ordered)} ${row.unit}`}
              </p>
            </div>
            <div className="flex flex-wrap gap-4">
              <label className="flex items-center gap-2">
                <input
                  inputMode="decimal"
                  className="input w-28 text-right"
                  aria-label={
                    row.name +
                    ", " +
                    (kind === "count"
                      ? sk
                        ? "množstvo"
                        : "quantity"
                      : sk
                        ? "prišlo"
                        : "arrived")
                  }
                  aria-invalid={
                    error &&
                    !!values[index]?.trim() &&
                    !valid(read(values[index]))
                  }
                  value={values[index] ?? ""}
                  onChange={({ target }) =>
                    setValues({ ...values, [index]: target.value })
                  }
                />
                <span className="min-w-6">{row.unit}</span>
              </label>
              {kind === "delivery" && (
                <label className="flex items-center gap-2">
                  <input
                    inputMode="decimal"
                    className="input w-24 text-right"
                    aria-label={
                      row.name + (sk ? ", cena za " : ", price per ") + row.unit
                    }
                    placeholder={
                      row.unitCost === null ? "" : format(row.unitCost)
                    }
                    value={costs[index] ?? ""}
                    onChange={({ target }) =>
                      setCosts({ ...costs, [index]: target.value })
                    }
                  />
                  € / {row.unit}
                </label>
              )}
            </div>
          </li>
        ))}
      </ul>
      {error && (
        <p role="alert" className="font-medium text-[var(--danger)]">
          {filled.length
            ? sk
              ? "Skontrolujte čísla. Môžu mať najviac štyri desatinné miesta."
              : "Check the numbers. They can have up to four decimal places."
            : sk
              ? "Vyplňte aspoň jeden riadok."
              : "Fill in at least one row."}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-3">
        <Action asChild>
          <Link href="/materials">{sk ? "Zrušiť" : "Cancel"}</Link>
        </Action>
        <Action type="submit" kind="main" loading={pending}>
          {sk ? "Uložiť" : "Save"}
        </Action>
      </div>
    </form>
  );
}

/** Who supplies a material, how long it takes and what a package holds. */
export function EditSupply({ row, sk }: { row: StockRow; sk: boolean }) {
  const { pending, save } = useChange(sk);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState(false);
  const field = (
    name: string,
    label: string,
    value: string | number,
    unit?: string,
    props: object = {},
  ) => (
    <label className="grid gap-1.5 font-semibold">
      <FieldLabel required={name === "leadDays"}>{label}</FieldLabel>
      <span className="flex items-center gap-2 font-normal">
        <input
          name={name}
          className={unit ? "input w-28 text-right" : "input w-full"}
          defaultValue={value}
          {...props}
        />
        {unit}
      </span>
    </label>
  );
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        setError(false);
      }}
    >
      <Dialog.Trigger>
        <Action
          type="button"
          aria-label={(sk ? "Upraviť " : "Edit ") + row.name}
        >
          {sk ? "Upraviť" : "Edit"}
        </Action>
      </Dialog.Trigger>
      <Dialog.Content maxWidth="440px" aria-describedby={undefined}>
        <Dialog.Title>{row.name}</Dialog.Title>
        <form
          noValidate
          className="grid gap-4"
          onChange={() => setError(false)}
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            const leadDays = read(String(data.get("leadDays")));
            const pack = String(data.get("pack")).trim();
            if (
              !Number.isInteger(leadDays) ||
              leadDays < 0 ||
              leadDays > 180 ||
              (pack && !(valid(read(pack)) && read(pack) > 0))
            )
              return setError(true);
            save(
              {
                kind: "supply",
                name: row.name,
                unit: row.unit,
                supplier: String(data.get("supplier")),
                leadDays,
                pack: pack ? read(pack) : null,
              },
              sk ? "Uložené" : "Saved",
              () => setOpen(false),
            );
          }}
        >
          {field(
            "supplier",
            sk ? "Dodávateľ" : "Supplier",
            row.supplier,
            undefined,
            { maxLength: 100 },
          )}
          {field(
            "leadDays",
            sk ? "Dodanie trvá" : "Delivery takes",
            row.leadDays,
            sk ? "dní" : "days",
            { inputMode: "numeric" },
          )}
          {field(
            "pack",
            sk ? "Jedno balenie má" : "One package holds",
            row.pack ?? "",
            row.unit,
            { inputMode: "decimal" },
          )}
          {error && (
            <p role="alert" className="font-medium text-[var(--danger)]">
              {sk
                ? "Dodanie môže trvať 0 až 180 dní a balenie musí mať kladné číslo."
                : "Delivery can take 0 to 180 days and a package needs a positive number."}
            </p>
          )}
          <div className="flex justify-end gap-3">
            <Dialog.Close>
              <Action type="button">{sk ? "Zrušiť" : "Cancel"}</Action>
            </Dialog.Close>
            <Action type="submit" kind="main" loading={pending}>
              {sk ? "Uložiť" : "Save"}
            </Action>
          </div>
        </form>
      </Dialog.Content>
    </Dialog.Root>
  );
}

export function Ordered({
  items,
  message,
  sk,
  children,
}: {
  items: { name: string; unit: string; quantity: number }[];
  message: string;
  sk: boolean;
  children: ReactNode;
}) {
  const { pending, save } = useChange(sk);
  return (
    <Action
      type="button"
      loading={pending}
      onClick={() => save({ kind: "ordered", items }, message)}
    >
      {children}
    </Action>
  );
}

/** Pixea only prepares the words. Buying stays with people. */
export function CopyList({ text, sk }: { text: string; sk: boolean }) {
  const { show } = useToast();
  return (
    <Action
      type="button"
      kind="main"
      onClick={async () => {
        const copied = await navigator.clipboard.writeText(text).then(
          () => true,
          () => false,
        );
        show(
          copied
            ? {
                type: "success",
                message: sk ? "Zoznam je skopírovaný" : "List copied",
              }
            : {
                type: "error",
                message: sk
                  ? "Kopírovanie sa nepodarilo."
                  : "Copying didn’t work.",
              },
        );
      }}
    >
      {sk ? "Skopírovať zoznam" : "Copy the list"}
    </Action>
  );
}

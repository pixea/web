import type { Snapshot } from "@/shop/model";
import type { Locales } from "@/i18n/locales";

export type RequestItem = { line?: string; photo?: string; note: string };
export type Reply = { answers: string[]; snapshot: Snapshot };

type Field =
  | "product"
  | "size"
  | "options"
  | "comment"
  | "added"
  | "removed"
  | "replaced"
  | "copies"
  | "sets"
  | "prints"
  | "lineTotal"
  | "recipient"
  | "phone"
  | "email"
  | "delivery"
  | "payment"
  | "destination"
  | "deliveryFee"
  | "paymentFee";

export type Change = {
  field: Field;
  before: string | number;
  after: string | number;
  line?: string;
  photo?: string;
  label?: string;
};

export function changes(before: Snapshot, after: Snapshot, locale: Locales) {
  const result: Change[] = [];
  function compare(
    field: Field,
    oldValue: Change["before"],
    newValue: Change["after"],
    location: Partial<Pick<Change, "line" | "photo" | "label">> = {},
  ) {
    if (oldValue !== newValue)
      result.push({ field, before: oldValue, after: newValue, ...location });
  }
  compare(
    "recipient",
    before.checkout.recipient ?? "",
    after.checkout.recipient ?? "",
  );
  for (const key of ["email", "phone", "delivery", "payment"] as const)
    compare(key, before.checkout[key], after.checkout[key]);
  for (const key of ["destination", "deliveryFee", "paymentFee"] as const)
    compare(key, before[key], after[key]);

  const prior = new Map(before.lines.map((line) => [line.item.id, line]));
  const next = new Map(after.lines.map((line) => [line.item.id, line]));
  for (const id of new Set([...prior.keys(), ...next.keys()])) {
    const a = prior.get(id),
      b = next.get(id);
    const group = { line: id, label: (a ?? b)!.name[locale] };
    if (a?.item.productId !== b?.item.productId)
      compare("product", a?.name[locale] ?? "", b?.name[locale] ?? "", group);
    const size = (n: number[] | undefined) => (n ? n.join(" × ") + " mm" : "");
    compare(
      "size",
      size(a?.item.size.dimensions),
      size(b?.item.size.dimensions),
      group,
    );
    compare(
      "options",
      a?.options[locale].join(", ") ?? "",
      b?.options[locale].join(", ") ?? "",
      group,
    );
    compare("comment", a?.item.comment ?? "", b?.item.comment ?? "", group);
    const originals = new Map(
      a?.item.files.items.map((file) => [file.id, file]),
    );
    const edited = new Map(b?.item.files.items.map((file) => [file.id, file]));
    for (const photo of new Set([...originals.keys(), ...edited.keys()])) {
      const old = originals.get(photo),
        current = edited.get(photo);
      const target = { line: id, photo, label: (old ?? current)!.name };
      if (!old) compare("added", "", current!.name, target);
      else if (!current) compare("removed", old.name, "", target);
      else if (old.s3Key !== current.s3Key)
        result.push({
          ...target,
          field: "replaced",
          before: old.name,
          after: current.name,
        });
      if (a?.perPhoto || b?.perPhoto)
        compare(
          "copies",
          old && a?.perPhoto ? (old.pieces ?? a.item.files.pieces ?? 1) : 0,
          current && b?.perPhoto
            ? (current.pieces ?? b.item.files.pieces ?? 1)
            : 0,
          target,
        );
    }
    compare(
      (b ?? a)!.perPhoto ? "prints" : "sets",
      a?.quantity ?? 0,
      b?.quantity ?? 0,
      group,
    );
    compare("lineTotal", a?.cents ?? 0, b?.cents ?? 0, group);
  }
  return result;
}

export function priceChange(
  original: number,
  proposed: number,
  locale: Locales,
) {
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "EUR",
    signDisplay: "exceptZero",
  }).format((proposed - original) / 100);
}

export function draftItem(item: Snapshot["lines"][number]["item"]) {
  return {
    id: item.id,
    productId: item.productId,
    size: item.size,
    configuration: item.configuration,
    files: {
      pieces: item.files.pieces,
      items: item.files.items.map(({ id, s3Key, pieces }) => ({
        id,
        s3Key,
        pieces,
      })),
    },
  };
}

export function draft(snapshot: Snapshot) {
  return {
    items: snapshot.lines.map(({ item }) => ({
      ...draftItem(item),
      comment: item.comment ?? "",
    })),
    checkout: snapshot.checkout,
  };
}

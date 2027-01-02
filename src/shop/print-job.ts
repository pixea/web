import type { Locales } from "@/i18n/locales";
import type { OrderItemFilePayload } from "@/db/validation";
import type { Line, Snapshot } from "@/shop/model";
import { printCrop } from "@/utils/photo-fit";
import { printFile } from "@/shop/archive";
import { getPhotos } from "@/utils/s3";
import { staff } from "@/shop/staff-labels";

type Printable = {
  reference: string;
  snapshot: Pick<Snapshot, "lines">;
};

/** Numbers stay those of the whole order, even for a part of it. */
export function printJob(
  order: Printable,
  locale: Locales,
  only: (line: Line, file: OrderItemFilePayload) => boolean = () => true,
) {
  const t = staff[locale];
  const instructions = ["Pixea #" + order.reference];
  const originals = order.snapshot.lines.flatMap((line, i) => {
    const wanted = line.item.files.items.map((file) => only(line, file));
    if (!wanted.includes(true)) return [];
    const size = line.item.size.dimensions.join(" × ") + " mm";
    instructions.push(
      "",
      `${t.line} ${i + 1} · ${line.name[locale]} · ${size}`,
      ...line.options[locale],
      (line.perPhoto ? t.copies : t.units) + ": " + line.quantity,
    );
    if (line.item.comment) {
      instructions.push(
        t.comment,
        ...line.item.comment
          .split(/\r\n|[\r\n\u2028\u2029]/)
          .map((text) => "> " + text),
      );
    }
    return line.item.files.items.flatMap((file, j) => {
      if (!wanted[j]) return [];
      const { name, copies } = printFile(line, i, j);
      instructions.push(name);
      const crop = printCrop(file, line.item.size.dimensions, locale);
      if (crop) instructions.push("  " + crop);
      return [
        {
          name,
          key: file.s3Key,
          size: file.size,
          copies,
          line: i,
          photo: j,
        },
      ];
    });
  });
  const entries = [
    {
      name: "Pixea.txt",
      data: new TextEncoder().encode(instructions.join("\n")),
    },
    ...originals,
  ];
  return { entries, originals };
}

export async function missingPhotos(
  originals: { key: string; size: number }[],
) {
  const photos = getPhotos();
  const unique = [
    ...new Map(originals.map((file) => [file.key, file])).values(),
  ];
  const missing = new Set<string>();
  for (let i = 0; i < unique.length; i += 8) {
    await Promise.all(
      unique.slice(i, i + 8).map(async (file) => {
        const head = await photos.head("original/" + file.key);
        if (head?.size !== file.size) missing.add(file.key);
      }),
    );
  }
  return missing;
}

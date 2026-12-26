import type { Locales } from "@/i18n/locales";
import type { AcceptedOrder } from "@/shop/orders";
import {printCrop} from "@/utils/photo-fit";
import { photoFilename } from "@/shop/archive";
import { getPhotos } from "@/utils/s3";
import { staff } from "./labels";

export function printJob(order: AcceptedOrder, locale: Locales) {
  const t = staff[locale];
  const instructions = ["Pixea #" + order.reference];
  const originals = order.snapshot.lines.flatMap((line, i) => {
    const size = line.item.size.dimensions.join(" × ") + " mm";
    instructions.push(
      "",
      `${t.line} ${i + 1} · ${line.name[locale]} · ${size}`,
      ...line.options[locale],
      (line.perPhoto ? t.copies : t.units) + ": " + line.quantity
    );
    return line.item.files.items.map((file, j) => {
      const copies = line.perPhoto
        ? (file.pieces ?? line.item.files.pieces ?? 1)
        : line.quantity;
      const name = `${i + 1}/${j + 1}-${photoFilename(file.name)}`;
      instructions.push(name + (line.perPhoto ? " × " + copies : ""));
      const crop=printCrop(file,line.item.size.dimensions,locale);
      if(crop) instructions.push("  "+crop);
      return {
        name,
        key: file.s3Key,
        size: file.size,
        copies,
        line: i,
        photo: j,
      };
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
  originals: { key: string; size: number }[]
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
      })
    );
  }
  return missing;
}

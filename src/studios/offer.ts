import type { Product } from "@/db/schema";
import { pricePerPrint } from "@/utils/pricing";
import type { Locales } from "@/i18n/locales";

export function printDefaults(product: Product) {
  return product.configuration.map((option) => ({
    id: option.id,
    value:
      option.default ||
      (option.required && option.type === "radio-card"
        ? option.options[0]?.id
        : "") ||
      "",
  }));
}

export function printOffer(product: Product, locale: Locales) {
  const { id, files, name, updated, size, slug } = product;
  const index = Math.max(
    0,
    size.options.findIndex((option) => option.common),
  );
  const dimensions = size.options[index].dimensions;
  const kind =
    /magnet/i.test(name[locale]) || /magnet/i.test(slug.en ?? "")
      ? "magnet"
      : slug.en === "canvas" || product.image === "/products/canvas.jpg"
        ? "canvas"
        : slug.en === "panels" || product.image === "/products/panel.jpg"
          ? "panel"
          : "prints";
  const cents = pricePerPrint(product, dimensions, printDefaults(product));
  return {
    id,
    name: name[locale],
    updated,
    kind,
    index,
    min: files.min ?? 1,
    max: files.max,
    dimensions:
      dimensions
        .map((mm) => new Intl.NumberFormat(locale).format(mm / 10))
        .join(" × ") + " cm",
    ratio: Math.max(...dimensions) / Math.min(...dimensions),
    cents,
  };
}

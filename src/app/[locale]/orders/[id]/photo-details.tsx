import type { OrderItemFilePayload } from "@/db/validation";
import type { Locales } from "@/i18n/locales";
import { photoFit } from "@/utils/photo-fit";

function fileSize(bytes: number, locale: Locales) {
  const [value, unit] =
    bytes >= 1_000_000 ? [bytes / 1_000_000, "MB"] : [bytes / 1000, "kB"];
  return (
    value.toLocaleString(locale, {
      maximumFractionDigits: value < 10 ? 1 : 0,
    }) +
    " " +
    unit
  );
}

/** What helps to judge a print: sharpness at its size, file and camera. */
export default function PhotoDetails({
  file,
  dimensions,
  locale,
}: {
  file: OrderItemFilePayload;
  dimensions: number[];
  locale: Locales;
}) {
  const metadata = file.metadata ?? {};
  const sk = locale === "sk";
  const text = (key: string) =>
    typeof metadata[key] === "string" ? metadata[key] : undefined;
  const number = (key: string) =>
    typeof metadata[key] === "number" ? metadata[key] : undefined;
  const width = number("width");
  const height = number("height");
  const fit = photoFit(metadata, dimensions);
  const exposure = number("ExposureTime");
  const shutter =
    exposure && exposure > 0
      ? exposure < 1
        ? `1/${Math.round(1 / exposure)} s`
        : `${exposure.toLocaleString(locale, { maximumSignificantDigits: 4 })} s`
      : undefined;
  const make = text("Make");
  const model = text("Model");
  const camera =
    make &&
    model &&
    !model.toLowerCase().startsWith(make.toLowerCase().split(" ")[0])
      ? make + " " + model
      : (model ?? make);
  const lens = text("LensModel");
  const aperture = number("FNumber");
  const focal = number("FocalLength");
  const iso = number("ISO");
  const taken = text("DateTimeOriginal");
  // The camera wrote its own local time, so no zone may shift it.
  const date = taken && new Date(taken + "Z");
  const rows: [string, string | undefined | false][] = [
    [
      sk ? "Súbor" : "File",
      [
        width && height && `${width} × ${height} px`,
        width &&
          height &&
          `${((width * height) / 1_000_000).toLocaleString(locale, { maximumFractionDigits: 1 })} Mpx`,
        (text("type") ?? text("format"))?.replace(/^image\//, "").toUpperCase(),
        fileSize(file.size, locale),
      ]
        .filter(Boolean)
        .join(" · "),
    ],
    [sk ? "Fotoaparát" : "Camera", camera],
    [sk ? "Objektív" : "Lens", lens],
    [
      sk ? "Expozícia" : "Exposure",
      [
        aperture && `ƒ/${aperture.toLocaleString(locale)}`,
        shutter,
        iso && `ISO ${iso}`,
        focal &&
          `${focal.toLocaleString(locale, { maximumFractionDigits: 1 })} mm`,
      ]
        .filter(Boolean)
        .join(" · "),
    ],
    [
      sk ? "Odfotené" : "Taken",
      date &&
        Number.isFinite(date.getTime()) &&
        new Intl.DateTimeFormat(locale, {
          dateStyle: "medium",
          timeStyle: "short",
          timeZone: "UTC",
        }).format(date),
    ],
    [sk ? "Upravené v" : "Edited in", text("Software")],
  ];
  return (
    <div className="mt-1 text-sm">
      {fit && (
        <p
          className={
            fit.soft
              ? "font-medium text-[var(--danger)]"
              : "text-[var(--muted)]"
          }
        >
          {fit.ppi} PPI ·{" "}
          {fit.soft
            ? sk
              ? "výtlačok môže byť neostrý"
              : "the print may look soft"
            : sk
              ? "dosť na ostrý výtlačok"
              : "enough for a sharp print"}
        </p>
      )}
      <dl className="text-[var(--muted)]">
        {rows.map(
          ([label, value]) =>
            value && (
              <div key={label} className="[overflow-wrap:anywhere]">
                <dt className="inline">{label}: </dt>
                <dd className="inline text-[var(--ink)]">{value}</dd>
              </div>
            ),
        )}
      </dl>
    </div>
  );
}

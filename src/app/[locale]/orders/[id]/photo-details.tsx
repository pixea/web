import { ChevronRightIcon } from "@heroicons/react/24/outline";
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

type Props = {
  file: OrderItemFilePayload;
  dimensions: number[];
  locale: Locales;
};

/** The one thing that decides whether a photo can be printed. */
export function Sharpness({ file, dimensions, locale }: Props) {
  const fit = photoFit(file.metadata ?? {}, dimensions);
  const sk = locale === "sk";
  if (!fit) return null;
  return (
    <p
      className={
        "mt-1 text-sm " +
        (fit.soft ? "font-medium text-[var(--danger)]" : "text-[var(--muted)]")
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
  );
}

/** File and camera facts, one per row, out of the way until needed. */
export function PhotoDetails({ file, locale }: Omit<Props, "dimensions">) {
  const metadata = file.metadata ?? {};
  const sk = locale === "sk";
  const text = (key: string) =>
    typeof metadata[key] === "string" ? metadata[key] : undefined;
  const number = (key: string) =>
    typeof metadata[key] === "number" ? metadata[key] : undefined;
  const width = number("width");
  const height = number("height");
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
  const rows: [string, string | number | undefined | false][] = [
    [
      sk ? "Rozmer" : "Size",
      width &&
        height &&
        `${width} × ${height} px (${((width * height) / 1_000_000).toLocaleString(locale, { maximumFractionDigits: 1 })} Mpx)`,
    ],
    [
      sk ? "Súbor" : "File",
      [
        (text("type") ?? text("format"))?.replace(/^image\//, "").toUpperCase(),
        fileSize(file.size, locale),
      ]
        .filter(Boolean)
        .join(", "),
    ],
    [sk ? "Fotoaparát" : "Camera", camera],
    [sk ? "Objektív" : "Lens", lens],
    [
      sk ? "Ohnisko" : "Focal length",
      focal &&
        `${focal.toLocaleString(locale, { maximumFractionDigits: 1 })} mm`,
    ],
    [
      sk ? "Clona" : "Aperture",
      aperture && `ƒ/${aperture.toLocaleString(locale)}`,
    ],
    [sk ? "Čas" : "Shutter", shutter],
    ["ISO", iso && String(iso)],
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
    <details className="group/details w-full text-sm">
      <summary className="flex min-h-9 w-fit cursor-pointer list-none items-center gap-1 font-medium text-[var(--link)] hover:underline [&::-webkit-details-marker]:hidden [@media(pointer:coarse)]:min-h-11">
        <ChevronRightIcon
          aria-hidden
          className="size-4 group-open/details:rotate-90 motion-safe:transition-transform"
        />
        {sk ? "Údaje o fotke" : "Photo details"}
      </summary>
      <table className="w-full table-fixed border-collapse text-left">
        <tbody>
          {rows.map(
            ([label, value]) =>
              value && (
                <tr key={label} className="border-t border-[var(--line)]">
                  <th
                    scope="row"
                    className="w-[38%] py-1.5 pr-3 align-top font-normal text-[var(--muted)]"
                  >
                    {label}
                  </th>
                  <td className="py-1.5 align-top [overflow-wrap:anywhere]">
                    {value}
                  </td>
                </tr>
              ),
          )}
        </tbody>
      </table>
    </details>
  );
}

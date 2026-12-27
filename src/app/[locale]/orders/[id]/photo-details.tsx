import type { OrderItemFilePayload } from "@/db/validation";
import type { Locales } from "@/i18n/locales";

export default function PhotoDetails({
  file,
  locale,
}: {
  file: OrderItemFilePayload;
  locale: Locales;
}) {
  const metadata = file.metadata;
  if (!metadata) return null;
  const sk = locale === "sk";
  const format = metadata.type || metadata.format;
  const summary = [
    metadata.width &&
      metadata.height &&
      `${metadata.width} × ${metadata.height} px`,
    typeof format === "string" && format.replace(/^image\//, "").toUpperCase(),
    `${file.size.toLocaleString(locale)} B`,
  ]
    .filter(Boolean)
    .join(" · ");
  const exposure = metadata.ExposureTime;
  const shutter =
    typeof exposure === "number" && exposure > 0
      ? exposure < 1 && Number.isInteger(1 / exposure)
        ? `1/${1 / exposure} s`
        : `${exposure.toLocaleString(locale, { maximumSignificantDigits: 4 })} s`
      : undefined;
  const camera = [
    [metadata.Make, metadata.Model].filter(Boolean).join(" "),
    metadata.FocalLength && `${metadata.FocalLength} mm`,
    typeof metadata.FNumber === "number" &&
      `ƒ/${metadata.FNumber.toLocaleString(locale)}`,
    shutter,
    metadata.ISO && `ISO ${metadata.ISO}`,
  ]
    .filter(Boolean)
    .join(" · ");
  const identifier =
    metadata.multipartETag || metadata.etag || metadata.checksum;
  const label =
    metadata.multipartETag ||
    (typeof identifier === "string" && /^[a-f0-9]{32}-\d+$/i.test(identifier))
      ? "Multipart ETag"
      : metadata.etag
        ? "ETag"
        : sk
          ? "Kontrolný súčet"
          : "Checksum";

  return (
    <div className="text-sm text-gray-11">
      <p className="text-xs leading-5">{summary}</p>
      {(camera || typeof identifier === "string") && (
        <details className="my-1.5">
          <summary className="w-fit cursor-pointer py-1 text-blue-11 hover:underline">
            {sk ? "Technické údaje" : "Technical details"}
          </summary>
          {camera && <p className="break-words">{camera}</p>}
          {typeof identifier === "string" && (
            <p className="my-1">
              {label}{" "}
              <code className="block select-all text-balance break-all text-xs tracking-tighter">
                {identifier}
              </code>
            </p>
          )}
        </details>
      )}
    </div>
  );
}

import { FieldLabel } from "@/components/field-label";
import { useLocale, useTranslations } from "next-intl";
import type { Details, Shipping } from "@/shop/model";
import type { Locales } from "@/i18n/locales";
import { copy } from "@/shop/copy";

export default function Contact({
  original,
  details,
  config,
  paid,
  update,
}: {
  original: Details;
  details: Details;
  config: Shipping;
  paid: boolean;
  update: (value: Details) => void;
}) {
  const locale = useLocale() as Locales;
  const labels = copy[locale];
  const t = useTranslations("Correction");
  const delivery = config[details.delivery];
  const input =
    "border border-gray-7 rounded-2 bg-panel-solid p-2 w-full min-w-0";
  const mark = (changed: boolean) =>
    changed && <span className="text-sm text-blue-11"> · {t("edited")}</span>;
  return (
    <details>
      <summary className="cursor-pointer font-medium py-1 text-blue-11">
        {t("details")}
        {mark(JSON.stringify(original) !== JSON.stringify(details))}
      </summary>
      <div
        id="correction-contact"
        tabIndex={-1}
        className="grid scroll-mt-24 gap-4 sm:grid-cols-2 mt-3 [&_input]:mt-1 [&_select]:mt-1"
      >
        {(["email", "phone"] as const).map((field) => (
          <label key={field}>
            <FieldLabel required>{labels[field]}</FieldLabel>
            {mark(original[field] !== details[field])}
            <input
              type={field === "email" ? "email" : "tel"}
              className={input}
              value={details[field]}
              onChange={(event) =>
                update({ ...details, [field]: event.target.value })
              }
            />
          </label>
        ))}
        <label>
          <FieldLabel required>{labels.delivery}</FieldLabel>
          {mark(details.delivery !== original.delivery)}
          <select
            className={input}
            value={details.delivery}
            onChange={(event) => {
              const next = event.target.value as Details["delivery"];
              update({
                ...details,
                delivery: next,
                point: "",
                payment:
                  config[next]?.collection === undefined
                    ? "transfer"
                    : details.payment,
              });
            }}
          >
            {(["courier", "zbox", "personal"] as const).map(
              (mode) =>
                config[mode] && (
                  <option
                    key={mode}
                    value={mode}
                    disabled={
                      paid &&
                      details.payment === "collection" &&
                      config[mode]?.collection === undefined
                    }
                  >
                    {labels[mode]}
                  </option>
                ),
            )}
          </select>
        </label>
        <label>
          {paid ? (
            labels.payment
          ) : (
            <FieldLabel required>{labels.payment}</FieldLabel>
          )}
          {mark(details.payment !== original.payment)}
          <select
            className={input}
            disabled={paid}
            value={details.payment}
            onChange={(event) =>
              update({
                ...details,
                payment: event.target.value as Details["payment"],
              })
            }
          >
            {config.transfer && (
              <option value="transfer">{labels.transfer}</option>
            )}
            {delivery?.collection !== undefined && (
              <option value="collection">
                {details.delivery === "personal"
                  ? labels.payAtPickup
                  : labels.collection}
              </option>
            )}
          </select>
        </label>
        {config.recipientRequired && details.delivery !== "personal" && (
          <label>
            {locale === "sk"
              ? "Meno a priezvisko príjemcu"
              : "Recipient’s full name"}
            <input
              className={input}
              required
              maxLength={160}
              value={details.recipient ?? ""}
              onChange={(e) =>
                update({ ...details, recipient: e.target.value })
              }
            />
          </label>
        )}
        {details.delivery !== "courier" ? (
          <label>
            <FieldLabel required>{labels.point}</FieldLabel>
            {mark(details.point !== original.point)}
            <select
              className={input}
              value={details.point}
              onChange={(event) =>
                update({ ...details, point: event.target.value })
              }
            >
              <option value="">{labels.point}</option>
              {(details.delivery === "personal"
                ? (config.locations ?? [])
                : config.points
              ).map((point) => (
                <option key={point.id} value={point.id}>
                  {point.label}
                </option>
              ))}
            </select>
          </label>
        ) : (
          (["street", "additional", "zip", "city"] as const).map((field) => (
            <label key={field}>
              <FieldLabel required={field !== "additional"}>
                {labels[field]}
              </FieldLabel>
              {mark(details.address[field] !== original.address[field])}
              <input
                className={input}
                value={details.address[field]}
                onChange={(event) =>
                  update({
                    ...details,
                    address: {
                      ...details.address,
                      [field]: event.target.value,
                    },
                  })
                }
              />
            </label>
          ))
        )}
      </div>
    </details>
  );
}

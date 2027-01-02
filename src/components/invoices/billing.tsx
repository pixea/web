import { useTranslations } from "next-intl";
import { CheckedField } from "@/components/shop/field";
import type { Locales } from "@/i18n/locales";
import { copy } from "@/shop/copy";
import type { Details } from "@/shop/model";
import type { Billing } from "@/shop/invoices/model";
import { POSTCODE } from "@/shop/contact";

export type Draft = Details & { separate?: boolean };
const blank: Billing = {
  type: "private",
  name: "",
  street: "",
  city: "",
  zip: "",
  country: "SK",
};

export function buyerFor(values: Draft): Billing {
  const buyer = values.billing ?? blank;
  return values.delivery === "courier" && !values.separate
    ? { ...buyer, ...values.address }
    : buyer;
}

export function BillingSummary({
  buy,
  locale,
}: {
  buy: Billing;
  locale: Locales;
}) {
  return (
    <div className="text-sm [overflow-wrap:anywhere]">
      <p className="font-semibold">{buy.name}</p>
      <p>
        {[
          buy.street,
          buy.additional,
          buy.zip + " " + buy.city,
          locale === "sk" ? "Slovensko" : "Slovakia",
        ]
          .filter(Boolean)
          .join(", ")}
      </p>
      {buy.type === "business" && (
        <p>
          {[
            "IČO " + buy.companyId,
            "DIČ " + buy.taxId,
            buy.vatId && "IČ DPH " + buy.vatId,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      )}
    </div>
  );
}

export default function BillingFields({
  values,
  update,
  locale,
}: {
  values: Draft;
  update: (patch: Partial<Draft>) => void;
  locale: Locales;
}) {
  const sk = locale === "sk";
  const t = copy[locale];
  const errors = useTranslations("Checkout.errors");
  const buyer = values.billing ?? blank;
  const company = buyer.type === "business";
  const courier = values.delivery === "courier";
  const toggle = "flex min-h-11 cursor-pointer items-center gap-3";
  const box = "size-5 shrink-0 cursor-pointer accent-[var(--link)]";
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1 text-xl font-bold leading-snug">
        {sk ? "Fakturačné údaje" : "Billing details"}
      </legend>
      <div className="mb-3 flex flex-wrap gap-x-6">
        <label className={toggle}>
          <input
            type="checkbox"
            className={box}
            checked={company}
            onChange={(event) => {
              const address = {
                street: buyer.street,
                city: buyer.city,
                zip: buyer.zip,
                country: buyer.country,
              };
              update({
                billing: event.target.checked
                  ? {
                      ...address,
                      type: "business",
                      name: "",
                      companyId: "",
                      taxId: "",
                    }
                  : { ...address, type: "private", name: "" },
              });
            }}
          />
          {sk ? "Nakupujem na firmu" : "Buying for a business"}
        </label>
        {courier && (
          <label className={toggle}>
            <input
              type="checkbox"
              className={box}
              checked={!!values.separate}
              onChange={(event) => update({ separate: event.target.checked })}
            />
            {sk ? "Iná fakturačná adresa" : "Different billing address"}
          </label>
        )}
      </div>
      <div className="grid gap-4">
        <CheckedField
          name="buyer"
          label={
            company
              ? sk
                ? "Názov firmy"
                : "Company name"
              : sk
                ? "Meno a priezvisko"
                : "Full name"
          }
          required
          autoComplete={company ? "billing organization" : "billing name"}
          value={buyer.name}
          maxLength={160}
          pattern=".*\S.*"
          onChange={(event) =>
            update({ billing: { ...buyer, name: event.target.value } })
          }
        />
        {company && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <CheckedField
              label="IČO"
              name="companyId"
              wrong={errors("companyId")}
              required
              value={buyer.companyId}
              inputMode="numeric"
              pattern="[0-9]{8}"
              maxLength={8}
              onChange={(event) =>
                update({ billing: { ...buyer, companyId: event.target.value } })
              }
            />
            <CheckedField
              label="DIČ"
              name="taxId"
              wrong={errors("taxId")}
              required
              value={buyer.taxId}
              inputMode="numeric"
              pattern="[0-9]{10}"
              maxLength={10}
              onChange={(event) =>
                update({ billing: { ...buyer, taxId: event.target.value } })
              }
            />
            <CheckedField
              label={sk ? "IČ DPH" : "VAT ID"}
              name="vatId"
              wrong={errors("vatId")}
              value={buyer.vatId ?? ""}
              pattern="SK[0-9]{10}"
              maxLength={12}
              onChange={(event) =>
                update({
                  billing: {
                    ...buyer,
                    vatId: event.target.value.toUpperCase() || undefined,
                  },
                })
              }
            />
          </div>
        )}
        {(!courier || values.separate) && (
          <>
            <CheckedField
              label={t.street}
              name="billingStreet"
              required
              autoComplete="billing address-line1"
              pattern=".*\S.*"
              maxLength={160}
              value={buyer.street}
              onChange={(event) =>
                update({ billing: { ...buyer, street: event.target.value } })
              }
            />
            <div className="grid grid-cols-[7rem_1fr] gap-3">
              <CheckedField
                label={t.zip}
                name="billingZip"
                wrong={errors("zip")}
                required
                autoComplete="billing postal-code"
                pattern={POSTCODE}
                maxLength={6}
                inputMode="numeric"
                value={buyer.zip}
                onChange={(event) =>
                  update({ billing: { ...buyer, zip: event.target.value } })
                }
              />
              <CheckedField
                label={t.city}
                name="billingCity"
                required
                autoComplete="billing address-level2"
                pattern=".*\S.*"
                maxLength={160}
                value={buyer.city}
                onChange={(event) =>
                  update({ billing: { ...buyer, city: event.target.value } })
                }
              />
            </div>
          </>
        )}
      </div>
    </fieldset>
  );
}

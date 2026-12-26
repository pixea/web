import { useState } from "react";
import { RadioCards } from "@radix-ui/themes";
import { useLocale, useTranslations } from "next-intl";
import type { OrderItemPayload } from "@/db/validation";
import type { PrintOptions } from "@/hooks/useCart/editor";
import type { Locales } from "@/i18n/locales";

type Option = PrintOptions["configuration"][number];

export default function Options({
  options,
  values,
  onChange,
}: {
  options: Option[];
  values: OrderItemPayload["configuration"];
  onChange: (value: OrderItemPayload["configuration"][0]) => void;
}) {
  const t = useTranslations("OrderItem");
  const locale = useLocale() as Locales;
  const [draft, setDraft] = useState<{ id: string; value: string }>();
  // Choices such as glossy or matte stay in sight. Only notes are tucked away.
  const extra = options.filter(
    (option) =>
      option.type === "textarea" && !(option.required && !option.default),
  );
  const shown = options.filter((option) => !extra.includes(option));

  const render = (option: Option) => {
    const { id } = option;
    const label = option.name[locale];
    const value = values.find((entry) => entry.id === id)?.value ?? "";
    const choices =
      option.type === "radio-card"
        ? [
            ...(option.required ? [] : [{ id: "", label: t("none") }]),
            ...option.options.map(({ id, name }) => ({
              id,
              label: name[locale],
            })),
          ]
        : [];
    return (
      <section key={id} className="flex flex-col gap-2.5">
        <h2>{label}</h2>
        {option.type === "textarea" ? (
          <textarea
            className="input"
            aria-label={label}
            required={option.required}
            value={draft?.id === id ? draft.value : value}
            onChange={(event) => setDraft({ id, value: event.target.value })}
            onBlur={(event) => {
              if (draft?.id === id && value !== event.target.value)
                onChange({ id, value: event.target.value });
              setDraft(undefined);
            }}
          />
        ) : (
          <RadioCards.Root
            aria-label={label}
            columns="2"
            gap="2"
            value={value}
            onValueChange={(next) => onChange({ id, value: next })}
          >
            {choices.map((choice) => (
              <RadioCards.Item
                key={choice.id}
                value={choice.id}
                className="choice min-h-14 break-words font-semibold"
              >
                {choice.label}
              </RadioCards.Item>
            ))}
          </RadioCards.Root>
        )}
      </section>
    );
  };

  return (
    <>
      {shown.map(render)}
      {extra.length > 0 && (
        <details>
          <summary className="text-link !list-item cursor-pointer py-2.5">
            {t("moreOptions")}
          </summary>
          <div className="mt-2 flex flex-col gap-5">{extra.map(render)}</div>
        </details>
      )}
    </>
  );
}

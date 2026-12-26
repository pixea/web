import { RadioCards } from "@radix-ui/themes";
import { useFormatter, useLocale } from "next-intl";
import type { RadioCardConfiguration } from "@/db/validation";
import type { Locales } from "@/i18n/locales";

export default function RadioCard({
  config,
  value,
  onChange,
}: {
  config: RadioCardConfiguration;
  value?: string | null;
  onChange: (value: string) => void;
}) {
  const locale = useLocale() as Locales;
  const format = useFormatter();
  return (
    <RadioCards.Root
      aria-label={config.name[locale]}
      columns="2"
      gap="2"
      value={value ?? ""}
      onValueChange={onChange}
    >
      {config.options.map(({ id, name, price }) => (
        <RadioCards.Item key={id} value={id} className="choice min-h-14">
          <span className="flex min-w-0 flex-col leading-tight">
            <strong className="break-words font-semibold">
              {name[locale]}
            </strong>
            {price.cost > 0 && (
              <span className="mt-0.5 text-sm">
                +{" "}
                {format.number(price.cost, {
                  style: "currency",
                  currency: "EUR",
                })}
              </span>
            )}
          </span>
        </RadioCards.Item>
      ))}
    </RadioCards.Root>
  );
}

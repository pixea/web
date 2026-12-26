import { CheckIcon } from "@heroicons/react/24/solid";
import type { OrderItemPayload } from "@/db/validation";
import type { PrintOptions } from "@/hooks/useCart/editor";
import type { Locales } from "@/i18n/locales";
import { Flex, RadioCards, Text, TextArea } from "@radix-ui/themes";
import { useFormatter, useLocale, useTranslations } from "next-intl";

type Props = {
  children?: React.ReactNode;
  product: PrintOptions;
  size?: OrderItemPayload["size"];
  onSizeChange: (size: OrderItemPayload["size"]) => void;
  values: OrderItemPayload["configuration"];
  onChange: (value: OrderItemPayload["configuration"][0]) => void;
};

export default function Configuration({
  children,
  product,
  size,
  onSizeChange,
  values,
  onChange,
}: Props) {
  const t = useTranslations("OrderItem");
  const locale = useLocale() as Locales;
  const format = useFormatter();
  const options = product.configuration;
  const required = options.filter(
    (option) => option.required && !option.default,
  );
  const extra = options.filter((option) => !required.includes(option));
  const sizeLabel = (dimensions: number[]) =>
    dimensions.map((n) => format.number(n / 10)).join(" × ") + " cm";

  function renderOption(option: PrintOptions["configuration"][number]) {
    const { id } = option;
    const value = values.find((entry) => entry.id === id)?.value ?? "";
    const label = option.name[locale];
    return (
      <Flex key={id} direction="column" gap="2">
        <Text weight="medium">{label}</Text>
        {option.type === "textarea" ? (
          <TextArea
            aria-label={label}
            required={option.required}
            defaultValue={value}
            onBlur={(event) => {
              if (value !== event.target.value)
                onChange({ id, value: event.target.value });
            }}
          />
        ) : (
          <RadioCards.Root
            aria-label={label}
            columns="2"
            value={value}
            onValueChange={(next) => onChange({ id, value: next })}
          >
            {!option.required && (
              <RadioCards.Item value="">{t("none")}</RadioCards.Item>
            )}
            {option.options.map((choice) => (
              <RadioCards.Item key={choice.id} value={choice.id}>
                {choice.name[locale]}
              </RadioCards.Item>
            ))}
          </RadioCards.Root>
        )}
      </Flex>
    );
  }

  return (
    <Flex direction="column" gap="4">
      <Flex direction="column" gap="2">
        <Text weight="medium">{t("size")}</Text>
        <RadioCards.Root
          aria-label={t("size")}
          gap="2"
          columns={product.size.options.length > 1 ? "2" : "1"}
          value={size?.dimensions.join("x") ?? ""}
          onValueChange={(next) => {
            const [width, height] = next.split("x").map(Number);
            onSizeChange({ dimensions: [width, height] });
          }}
        >
          {product.size.options.map(({ dimensions }) => (
            <RadioCards.Item
              key={dimensions.join("x")}
              value={dimensions.join("x")}
              className="gap-1 aria-checked:bg-blue-2 aria-checked:text-blue-11 aria-checked:font-medium"
            >
              {dimensions.join() === size?.dimensions.join() && (
                <CheckIcon aria-hidden className="size-4 shrink-0" />
              )}
              {sizeLabel(dimensions)}
            </RadioCards.Item>
          ))}
        </RadioCards.Root>
        {children}
      </Flex>
      {required.map(renderOption)}
      {extra.length > 0 && (
        <details>
          <summary className="cursor-pointer font-medium py-2">
            {t("moreOptions")}
          </summary>
          <Flex direction="column" gap="4" mt="2">
            {extra.map(renderOption)}
          </Flex>
        </details>
      )}
    </Flex>
  );
}

import { printDimensions } from "@/shop/labels";
import type { Offer } from "@/shop/bag";
import type { Choices } from "@/db/validation";
import type { Locales } from "@/i18n/locales";
import { Flex, Heading, RadioCards, Text, TextArea } from "@radix-ui/themes";
import { useLocale, useTranslations } from "next-intl";

const columns = { initial: "2", xs: "3", sm: "4", md: "3" } as const;
export default function Configuration({
  product,
  item,
  change,
}: {
  product: Offer;
  item: Choices;
  change: (item: Choices) => void;
}) {
  const t = useTranslations("OrderItem");
  const locale = useLocale() as Locales;
  return (
    <Flex direction="column" gap="4" width="100%">
      <Flex direction="column" gap="2">
        <Heading as="h3" size="3">
          {t("size")}
        </Heading>
        <RadioCards.Root
          columns={columns}
          aria-label={t("size")}
          value={item.size?.dimensions.join("x") ?? ""}
          onValueChange={(value) =>
            change({
              ...item,
              size: {
                dimensions: value.split("x").map(Number) as [number, number],
              },
            })
          }
        >
          {product.size.options.map(({ dimensions }) => (
            <RadioCards.Item
              key={dimensions.join("x")}
              value={dimensions.join("x")}
            >
              <Text weight="bold">{printDimensions(dimensions, locale)}</Text>
            </RadioCards.Item>
          ))}
        </RadioCards.Root>
      </Flex>
      {product.configuration.map((c) => {
        const value =
          item.configuration.find((entry) => entry.id === c.id)?.value ?? "";
        const set = (value: string) =>
          change({
            ...item,
            configuration: item.configuration.map((entry) =>
              entry.id === c.id ? { id: c.id, value } : entry,
            ),
          });
        return (
          <Flex direction="column" gap="2" key={c.id}>
            <Heading as="h3" size="3">
              {c.name[locale]}
              {c.required && " *"}
            </Heading>
            {c.type === "radio-card" ? (
              <RadioCards.Root
                columns={columns}
                aria-label={c.name[locale]}
                value={value}
                onValueChange={set}
              >
                {c.options.map((option) => (
                  <RadioCards.Item key={option.id} value={option.id}>
                    <Flex direction="column" width="100%">
                      <Text weight="bold">{option.name[locale]}</Text>
                      {option.description?.[locale] && (
                        <Text size="2" color="gray">
                          {option.description[locale]}
                        </Text>
                      )}
                    </Flex>
                  </RadioCards.Item>
                ))}
              </RadioCards.Root>
            ) : (
              <TextArea
                key={value}
                aria-label={c.name[locale]}
                defaultValue={value}
                maxLength={2000}
                onBlur={(e) => {
                  if (e.target.value !== value) set(e.target.value);
                }}
              />
            )}
          </Flex>
        );
      })}
    </Flex>
  );
}

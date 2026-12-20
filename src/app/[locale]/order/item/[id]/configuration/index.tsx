import {
  ChevronDownIcon,
  AdjustmentsHorizontalIcon,
} from "@heroicons/react/24/outline";
import { labels, printDimensions } from "@/shop/labels";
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
  children,
}: {
  product: Offer;
  item: Choices;
  change: (item: Choices) => void;
  children: React.ReactNode;
}) {
  const t = useTranslations("OrderItem");
  const locale = useLocale() as Locales;
  type Option = Offer["configuration"][number];
  const selection = (c: Option) =>
    item.configuration.find((entry) => entry.id === c.id)?.value ?? "";
  const essential = (c: Option) => c.required && !c.default;
  const extra = product.configuration.filter((c) => !essential(c));
  const summary = extra
    .map((c) =>
      c.type === "radio-card"
        ? c.options.find((o) => o.id === selection(c))?.name[locale]
        : "",
    )
    .filter(Boolean)
    .join(" · ");
  function control(c: Option) {
    const value = selection(c);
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
  }
  return (
    <Flex direction="column" gap="4" width="100%">
      <Flex direction="column" gap="2">
        <Heading as="h2" size="5" className="flex items-center gap-2">
          <AdjustmentsHorizontalIcon className="size-6" />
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
      {product.configuration.filter(essential).map(control)}
      {(extra.length > 0 || children) && (
        <details className="group border-t border-gray-5">
          <summary className="flex items-center justify-between cursor-pointer gap-4 py-3">
            <Text weight="medium" className="shrink-0">
              {labels[locale].options}
            </Text>
            <Text
              color="gray"
              size="2"
              className="ml-auto truncate group-open:hidden"
            >
              {summary}
            </Text>
            <ChevronDownIcon className="size-4 shrink-0 group-open:rotate-180" />
          </summary>
          <Flex direction="column" gap="4">
            {extra.map(control)}
            {children}
          </Flex>
        </details>
      )}
    </Flex>
  );
}

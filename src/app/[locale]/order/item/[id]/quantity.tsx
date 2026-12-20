import { IconButton, Text, TextField } from "@radix-ui/themes";
import { PlusIcon, MinusIcon } from "@heroicons/react/24/solid";
import { useTranslations } from "next-intl";

export default function Quantity({
  title,
  value,
  change,
  compact = false,
}: {
  title: string;
  value: number;
  change: (n: number) => void;
  compact?: boolean;
}) {
  const t = useTranslations("OrderItem");
  const step = (delta: number) => (
    <IconButton
      type="button"
      color="gray"
      size={compact ? "1" : "2"}
      variant="soft"
      aria-label={(delta < 0 ? "− " : "+ ") + title}
      disabled={delta < 0 ? value <= 1 : value >= 999}
      onClick={() => change(value + delta)}
    >
      {delta < 0 ? (
        <MinusIcon className="size-4" />
      ) : (
        <PlusIcon className="size-4" />
      )}
    </IconButton>
  );
  return (
    <TextField.Root
      key={value}
      type="number"
      min={1}
      max={999}
      inputMode="numeric"
      size={compact ? "2" : "3"}
      className={"print-count text-center " + (compact ? "w-full" : "w-40")}
      defaultValue={value}
      aria-label={title}
      onBlur={(e) => {
        const n = e.currentTarget.valueAsNumber;
        e.currentTarget.value = String(value);
        if (Number.isInteger(n) && n >= 1 && n <= 999 && n !== value) change(n);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
      }}
    >
      <TextField.Slot px="1">{step(-1)}</TextField.Slot>
      {!compact && (
        <TextField.Slot pl="0">
          <Text color="gray" size="3">
            {t("pieces", { value })}
          </Text>
        </TextField.Slot>
      )}
      <TextField.Slot px="1">{step(1)}</TextField.Slot>
    </TextField.Root>
  );
}

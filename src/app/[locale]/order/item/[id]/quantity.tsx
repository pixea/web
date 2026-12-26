import { IconButton, TextField } from "@radix-ui/themes";
import { MinusIcon, PlusIcon } from "@heroicons/react/24/outline";
import { useState } from "react";
import { useTranslations } from "next-intl";

interface Props {
  label: string;
  value: number;
  onChange: (value: number) => void;
}

export default function Quantity({ label, value, onChange }: Props) {
  const t = useTranslations("OrderItem");
  const [text, setText] = useState<string>();
  const number = Number(text ?? value);
  const valid = Number.isInteger(number) && number >= 1 && number <= 999;

  return (
    <TextField.Root
      aria-label={label}
      aria-invalid={!valid}
      title={!valid ? t("errors.copies") : undefined}
      type="text"
      inputMode="numeric"
      maxLength={3}
      value={text ?? value}
      onChange={(event) => {
        const input = event.target.value;
        if (!/^\d{0,3}$/.test(input)) return;
        setText(input);
        if (Number(input) > 0) onChange(Number(input));
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") return event.currentTarget.blur();
        if (!valid || !["ArrowDown", "ArrowUp"].includes(event.key)) return;
        event.preventDefault();
        const value = number + (event.key === "ArrowUp" ? 1 : -1);
        if (value >= 1 && value <= 999) {
          setText(String(value));
          onChange(value);
        }
      }}
      onBlur={() => setText(undefined)}
      className="text-center w-full max-w-36 tabular-nums"
      color={valid ? "gray" : "red"}
      size="3"
    >
      <TextField.Slot pl="1">
        <IconButton
          aria-label={t("less", { name: label })}
          color="gray"
          type="button"
          variant="soft"
          size="2"
          disabled={!valid || number <= 1}
          onClick={() => onChange(number - 1)}
        >
          <MinusIcon className="size-4" />
        </IconButton>
      </TextField.Slot>
      <TextField.Slot pr="1">
        <IconButton
          aria-label={t("more", { name: label })}
          color="gray"
          type="button"
          variant="soft"
          size="2"
          disabled={!valid || number >= 999}
          onClick={() => onChange(number + 1)}
        >
          <PlusIcon className="size-4" />
        </IconButton>
      </TextField.Slot>
    </TextField.Root>
  );
}

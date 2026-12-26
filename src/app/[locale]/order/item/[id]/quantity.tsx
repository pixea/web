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
      title={t("errors.copies")}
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
      onBlur={() => setText(undefined)}
      className="text-center max-w-36"
      color={valid ? "gray" : "red"}
      size="3"
    >
      <TextField.Slot pl="1">
        <IconButton
          aria-label={t("less", { name: label })}
          color="gray"
          variant="ghost"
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
          variant="ghost"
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

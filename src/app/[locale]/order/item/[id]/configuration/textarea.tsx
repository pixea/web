import { useLocale } from "next-intl";
import { debounce } from "radash";
import { useMemo } from "react";
import type { TextareaConfiguration } from "@/db/validation";
import type { Locales } from "@/i18n/locales";

export default function Textarea({
  config,
  value,
  onChange,
}: {
  config: TextareaConfiguration;
  value?: string | null;
  onChange: (value: string) => void;
}) {
  const locale = useLocale() as Locales;
  const save = useMemo(() => debounce({ delay: 1000 }, onChange), [onChange]);
  return (
    <textarea
      className="input"
      aria-label={config.name[locale]}
      defaultValue={value ?? undefined}
      onChange={(event) => save(event.target.value)}
      onBlur={(event) => {
        save.cancel();
        if (event.target.value !== (value ?? "")) onChange(event.target.value);
      }}
    />
  );
}

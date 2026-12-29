import { FieldLabel } from "@/components/field-label";
import { TrashIcon } from "@heroicons/react/24/outline";
import { IconButton, TextField } from "@radix-ui/themes";
import { useTranslations } from "next-intl";
import type { Material } from "@/shop/materials";

export type MaterialDraft = Omit<Material, "quantity" | "unitCost"> & {
  quantity: string;
  unitCost: string;
};

export const blankMaterial = { name: "", unit: "", quantity: "", unitCost: "" };

export function draftMaterial<T extends Material>({
  quantity,
  unitCost,
  ...rest
}: T) {
  return { ...rest, quantity: String(quantity), unitCost: String(unitCost) };
}

export function readMaterial<T extends MaterialDraft>({
  quantity,
  unitCost,
  ...rest
}: T) {
  return {
    ...rest,
    quantity: quantity.trim() ? Number(quantity) : NaN,
    unitCost: unitCost.trim() ? Number(unitCost) : NaN,
  };
}

export default function MaterialFields<T extends MaterialDraft>({
  draft,
  onChange,
  remove,
  usage,
  autoFocus,
}: {
  draft: T;
  onChange: (next: T) => void;
  remove: () => void;
  usage: string;
  autoFocus?: boolean;
}) {
  const t = useTranslations("Materials");
  return (
    <div className="relative min-w-0">
      <div className="grid min-w-0 grid-cols-2 gap-3 sm:grid-cols-[2fr_1fr_1fr_1fr] sm:pr-12">
        {(["name", "unit", "quantity", "unitCost"] as const).map((key) => (
          <label
            key={key}
            className={`grid min-w-0 content-end gap-1 text-sm font-medium ${key === "unit" ? "max-sm:pr-11" : ""}`}
          >
            <FieldLabel required>
              <span>{key === "quantity" ? usage : t(key)}</span>
            </FieldLabel>
            <TextField.Root
              size="3"
              autoFocus={autoFocus && key === "name"}
              required
              {...(key === "name" || key === "unit"
                ? { maxLength: key === "name" ? 100 : 24 }
                : ({
                    type: "number",
                    inputMode: "decimal",
                    min: 0,
                    max: 10000000,
                    step: 0.0001,
                  } as const))}
              value={draft[key]}
              onChange={(event) =>
                onChange({ ...draft, [key]: event.target.value })
              }
            />
          </label>
        ))}
      </div>
      <IconButton
        type="button"
        className="!absolute right-0 top-6 !m-0 !box-border !size-10 sm:bottom-0 sm:top-auto"
        size="3"
        variant="ghost"
        color="red"
        highContrast
        aria-label={t("remove")}
        title={t("remove")}
        onClick={remove}
      >
        <TrashIcon className="size-4" />
      </IconButton>
    </div>
  );
}

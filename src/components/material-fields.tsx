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
    quantity: quantity ? Number(quantity) : NaN,
    unitCost: unitCost ? Number(unitCost) : NaN,
  };
}

export default function MaterialFields<T extends MaterialDraft>({
  draft,
  onChange,
  remove,
  usage,
}: {
  draft: T;
  onChange: (next: T) => void;
  remove: () => void;
  usage: string;
}) {
  const t = useTranslations("Materials");
  return (
    <div className="flex items-start gap-2 sm:items-end">
      <div className="grid min-w-0 flex-1 grid-cols-2 gap-3 sm:grid-cols-[2fr_1fr_1fr_1fr]">
        {(["name", "unit", "quantity", "unitCost"] as const).map((key) => (
          <label
            key={key}
            className="grid min-w-0 content-end gap-1 text-sm font-medium"
          >
            <span>{key === "quantity" ? usage : t(key)}</span>
            <TextField.Root
              size="3"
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
        className="!mx-0 !mb-0 !mt-6 sm:!mt-0"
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

"use client";

import {
  ArrowDownIcon,
  ArrowUpIcon,
  TrashIcon,
} from "@heroicons/react/24/outline";
import { Button, IconButton, TextField } from "@radix-ui/themes";
import { useTranslations } from "next-intl";
import {
  productSchema,
  type ProductPayload,
  type RadioCardConfiguration,
} from "@/db/validation";

const settings = productSchema.pick({ size: true, configuration: true });
type Question = ProductPayload["configuration"][number];
type Label = Question["name"];

function newChoice(): RadioCardConfiguration["options"][number] {
  return {
    id: crypto.randomUUID(),
    name: { sk: "", en: "" },
    price: { type: "fixed", cost: 0, margin: 0 },
  };
}

function Names({
  label,
  value,
  onChange,
}: {
  label: string;
  value: Label;
  onChange: (name: Label) => void;
}) {
  return (
    <div className="grid min-w-0 flex-1 grid-cols-2 gap-3">
      {(["sk", "en"] as const).map((locale) => (
        <label key={locale} className="space-y-1 text-sm font-medium">
          <span>
            {label} ({locale.toUpperCase()})
          </span>
          <TextField.Root
            required
            value={value[locale]}
            onChange={(event) =>
              onChange({ ...value, [locale]: event.target.value })
            }
          />
        </label>
      ))}
    </div>
  );
}

function RowActions<T>({
  items,
  index,
  onChange,
  keepOne,
}: {
  items: T[];
  index: number;
  onChange: (items: T[]) => void;
  keepOne?: boolean;
}) {
  const t = useTranslations("Settings");
  function move(by: number) {
    const next = [...items];
    next.splice(index, 1);
    next.splice(index + by, 0, items[index]);
    onChange(next);
  }
  return (
    <div className="flex items-center gap-2">
      <IconButton
        size={{ initial: "3", sm: "2" }}
        type="button"
        aria-label={t("up")}
        title={t("up")}
        color="gray"
        variant="soft"
        disabled={index === 0}
        onClick={() => move(-1)}
      >
        <ArrowUpIcon className="size-4" />
      </IconButton>
      <IconButton
        size={{ initial: "3", sm: "2" }}
        type="button"
        aria-label={t("down")}
        title={t("down")}
        color="gray"
        variant="soft"
        disabled={index === items.length - 1}
        onClick={() => move(1)}
      >
        <ArrowDownIcon className="size-4" />
      </IconButton>
      <IconButton
        size={{ initial: "3", sm: "2" }}
        type="button"
        aria-label={t("remove")}
        title={t("remove")}
        color="red"
        variant="soft"
        disabled={keepOne && items.length === 1}
        onClick={() => onChange(items.filter((_, i) => i !== index))}
      >
        <TrashIcon className="size-4" />
      </IconButton>
    </div>
  );
}

function Choices({
  field,
  onChange,
}: {
  field: RadioCardConfiguration;
  onChange: (next: Question) => void;
}) {
  const t = useTranslations("Settings");
  const setOptions = (options: RadioCardConfiguration["options"]) => {
    const selected = options.find((option) => option.id === field.default);
    onChange({ ...field, options, default: selected?.id });
  };
  return (
    <>
      {field.options.map((option, i) => (
        <fieldset
          key={option.id}
          className="flex flex-col gap-3 sm:flex-row sm:items-end"
        >
          <legend className="sr-only">
            {t("choice")} {i + 1}
          </legend>
          <Names
            label={t("choice")}
            value={option.name}
            onChange={(name) =>
              setOptions(field.options.with(i, { ...option, name }))
            }
          />
          <div className="flex items-center justify-between gap-5">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={option.id === field.default}
                onChange={(event) =>
                  onChange({
                    ...field,
                    default: event.target.checked ? option.id : undefined,
                  })
                }
              />
              {t("default")}
            </label>
            <RowActions
              items={field.options}
              index={i}
              onChange={setOptions}
              keepOne
            />
          </div>
        </fieldset>
      ))}
      <Button
        type="button"
        variant="soft"
        onClick={() => setOptions([...field.options, newChoice()])}
      >
        {t("addChoice")}
      </Button>
    </>
  );
}

export default function Settings({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const t = useTranslations("Settings");
  let product: ProductPayload;
  try {
    product = JSON.parse(value);
    if (!settings.safeParse(product).success) throw new Error();
  } catch {
    return <p role="alert">{t("invalid")}</p>;
  }
  const sizes = product.size.options;
  const questions = product.configuration;
  function change(update: Partial<ProductPayload>) {
    onChange(JSON.stringify({ ...product, ...update }, null, 2));
  }
  function setSizes(options: ProductPayload["size"]["options"]) {
    change({ size: { ...product.size, options } });
  }
  const setQuestions = (configuration: Question[]) => change({ configuration });
  function addQuestion(type: Question["type"]) {
    const base = {
      id: "q" + crypto.randomUUID().replaceAll("-", ""),
      name: { sk: "", en: "" },
    };
    setQuestions([
      ...questions,
      type === "textarea"
        ? { ...base, type }
        : { ...base, type, options: [newChoice()] },
    ]);
  }

  return (
    <div className="max-w-3xl space-y-8 [&_input[type=checkbox]]:size-4 [&_input[type=checkbox]]:accent-blue-9 [&_input]:scroll-mt-52">
      <section className="space-y-4">
        <h2 className="text-xl font-semibold">{t("sizes")}</h2>
        {sizes.map((size, index) => (
          <fieldset
            key={index}
            className="flex flex-col gap-3 sm:flex-row sm:items-end"
          >
            <legend className="sr-only">
              {t("size")} {index + 1}
            </legend>
            <div className="grid flex-1 grid-cols-2 gap-3">
              {(["width", "height"] as const).map((axis, i) => (
                <label key={axis} className="space-y-1 text-sm font-medium">
                  <span>{t(axis)} (mm)</span>
                  <TextField.Root
                    type="number"
                    step="any"
                    min="0.01"
                    value={size.dimensions[i] || ""}
                    required
                    onChange={(event) =>
                      setSizes(
                        sizes.with(index, {
                          ...size,
                          dimensions: size.dimensions.with(
                            i,
                            Number(event.target.value),
                          ),
                        }),
                      )
                    }
                  />
                </label>
              ))}
            </div>
            <div className="flex items-center justify-between gap-5">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={!!size.common}
                  onChange={(event) =>
                    setSizes(
                      sizes.map((entry, i) => ({
                        ...entry,
                        common: i === index && event.target.checked,
                      })),
                    )
                  }
                />
                {t("default")}
              </label>
              <RowActions
                items={sizes}
                index={index}
                onChange={setSizes}
                keepOne
              />
            </div>
          </fieldset>
        ))}
        <Button
          type="button"
          variant="soft"
          onClick={() => setSizes([...sizes, { dimensions: [0, 0] }])}
        >
          {t("addSize")}
        </Button>
      </section>

      <section className="space-y-4">
        <h2 className="text-xl font-semibold">{t("questions")}</h2>
        {questions.map((field, index) => {
          const setQuestion = (next: Question) =>
            setQuestions(questions.with(index, next));
          return (
            <fieldset
              key={field.id}
              className="space-y-4 border-t border-gray-6 py-4"
            >
              <legend className="sr-only">
                {t("question")} {index + 1}
              </legend>
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={!!field.required}
                    onChange={(event) =>
                      setQuestion({ ...field, required: event.target.checked })
                    }
                  />
                  {t("required")}
                </label>
                <RowActions
                  items={questions}
                  index={index}
                  onChange={setQuestions}
                />
              </div>
              <Names
                label={t("question")}
                value={field.name}
                onChange={(name) => setQuestion({ ...field, name })}
              />
              {field.type === "radio-card" ? (
                <Choices field={field} onChange={setQuestion} />
              ) : (
                <label className="block space-y-1 text-sm font-medium">
                  <span>{t("defaultText")}</span>
                  <TextField.Root
                    value={field.default ?? ""}
                    onChange={(event) =>
                      setQuestion({
                        ...field,
                        default: event.target.value || undefined,
                      })
                    }
                  />
                </label>
              )}
            </fieldset>
          );
        })}
        <div className="flex flex-wrap gap-3">
          <Button
            type="button"
            variant="soft"
            onClick={() => addQuestion("radio-card")}
          >
            {t("addQuestion")}
          </Button>
          <Button
            type="button"
            variant="soft"
            onClick={() => addQuestion("textarea")}
          >
            {t("addText")}
          </Button>
        </div>
      </section>
    </div>
  );
}

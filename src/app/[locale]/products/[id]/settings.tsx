"use client";

import { FieldLabel } from "@/components/field-label";
import {
  PlusIcon,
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
  slug,
}: {
  label: string;
  slug?: boolean;
  value: Label;
  onChange: (name: Label) => void;
}) {
  return (
    <div className="grid min-w-0 flex-1 grid-cols-2 gap-3">
      {(["sk", "en"] as const).map((locale) => (
        <label key={locale} className="min-w-0 space-y-1.5 text-sm font-medium">
          <span>
            <FieldLabel required>
              {label} ({locale.toUpperCase()})
            </FieldLabel>
          </span>
          <TextField.Root
            size="3"
            required
            pattern={slug ? "[a-zA-Z0-9][a-zA-Z0-9_\\-]*" : undefined}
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
    <div className="flex items-center gap-0.5">
      <IconButton
        size="3"
        type="button"
        aria-label={t("up")}
        title={t("up")}
        color="gray"
        variant="ghost"
        className="!m-0 !box-border !size-10"
        disabled={index === 0}
        onClick={() => move(-1)}
      >
        <ArrowUpIcon className="size-4" />
      </IconButton>
      <IconButton
        size="3"
        type="button"
        aria-label={t("down")}
        title={t("down")}
        color="gray"
        variant="ghost"
        className="!m-0 !box-border !size-10"
        disabled={index === items.length - 1}
        onClick={() => move(1)}
      >
        <ArrowDownIcon className="size-4" />
      </IconButton>
      <IconButton
        size="3"
        type="button"
        aria-label={t("remove")}
        title={t("remove")}
        color="red"
        highContrast
        variant="ghost"
        className="!m-0 !box-border !size-10"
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
          className="flex min-w-0 flex-col gap-2 border-b border-gray-6 pb-3 last-of-type:border-b-0 sm:flex-row sm:items-end sm:gap-4"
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
          <div className="flex items-center justify-between gap-3">
            <label className="flex min-h-10 items-center gap-2 text-sm font-medium">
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
        size="3"
        variant="soft"
        onClick={() => setOptions([...field.options, newChoice()])}
      >
        <PlusIcon className="size-4" />
        {t("addChoice")}
      </Button>
    </>
  );
}

function productSlug(name: string) {
  return name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export default function Settings({
  value,
  onChange,
  creating,
}: {
  creating: boolean;
  value: string;
  onChange: (value: string) => void;
}) {
  const t = useTranslations("Settings");
  const products = useTranslations("Products");
  let product: ProductPayload;
  try {
    product = JSON.parse(value);
    if (creating) product = productSchema.parse(product);
    else if (!settings.safeParse(product).success) throw new Error();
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
    <div className="max-w-3xl space-y-9 [&_input[type=checkbox]]:size-[18px] [&_input[type=checkbox]]:accent-blue-9 [&_input]:scroll-mt-32">
      {creating && (
        <section className="space-y-4">
          <h2 className="text-xl font-semibold">{products(product.status)}</h2>
          <Names
            label={products("name")}
            value={product.name}
            onChange={(name) => {
              const slug = { ...product.slug };
              for (const lang of ["sk", "en"] as const) {
                if (slug[lang] === productSlug(product.name[lang]))
                  slug[lang] = productSlug(name[lang]);
              }
              change({ name, slug });
            }}
          />
          <Names
            slug
            label={products("slug")}
            value={product.slug}
            onChange={(slug) => change({ slug })}
          />
          <label className="flex min-h-10 items-center gap-2 text-sm font-medium">
            <input
              type="checkbox"
              checked={product.files.piecePerFile}
              onChange={(event) =>
                change({
                  files: {
                    ...product.files,
                    piecePerFile: event.target.checked,
                  },
                })
              }
            />
            {products("perFile")}
          </label>
        </section>
      )}
      <section className="space-y-4">
        <h2 className="text-xl font-semibold">{t("sizes")}</h2>
        {sizes.map((size, index) => (
          <fieldset
            key={index}
            className="flex min-w-0 flex-col gap-2 border-b border-gray-6 pb-3 last-of-type:border-b-0 sm:flex-row sm:items-end sm:gap-4"
          >
            <legend className="sr-only">
              {t("size")} {index + 1}
            </legend>
            <div className="grid flex-1 grid-cols-2 gap-3">
              {(["width", "height"] as const).map((axis, i) => (
                <label
                  key={axis}
                  className="min-w-0 space-y-1.5 text-sm font-medium"
                >
                  <FieldLabel required>
                    <span>{t(axis)} (mm)</span>
                  </FieldLabel>
                  <TextField.Root
                    size="3"
                    type="number"
                    inputMode="decimal"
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
            <div className="flex items-center justify-between gap-3">
              <label className="flex min-h-10 items-center gap-2 text-sm font-medium">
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
          size="3"
          variant="soft"
          onClick={() => setSizes([...sizes, { dimensions: [0, 0] }])}
        >
          <PlusIcon className="size-4" />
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
              className="min-w-0 space-y-4 rounded-4 border border-gray-6 p-4 sm:p-5"
            >
              <legend className="sr-only">
                {t("question")} {index + 1}
              </legend>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold">
                  {t("question")} {index + 1}
                </h3>
                <div className="flex flex-1 basis-full sm:basis-auto items-center justify-between gap-1 sm:justify-end sm:gap-5">
                  <label className="flex min-h-10 items-center gap-2 text-sm font-medium">
                    <input
                      type="checkbox"
                      checked={!!field.required}
                      onChange={(event) =>
                        setQuestion({
                          ...field,
                          required: event.target.checked,
                        })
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
              </div>
              <Names
                label={t("question")}
                value={field.name}
                onChange={(name) => setQuestion({ ...field, name })}
              />
              {field.type === "radio-card" ? (
                <div className="space-y-4 border-t border-gray-6 pt-4">
                  <Choices field={field} onChange={setQuestion} />
                </div>
              ) : (
                <label className="block space-y-1 text-sm font-medium">
                  <FieldLabel required={false}>
                    <span>{t("defaultText")}</span>
                  </FieldLabel>
                  <TextField.Root
                    size="3"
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
            size="3"
            variant="soft"
            onClick={() => addQuestion("radio-card")}
          >
            {t("addQuestion")}
          </Button>
          <Button
            type="button"
            size="3"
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

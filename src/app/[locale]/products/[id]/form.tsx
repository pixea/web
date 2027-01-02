"use client";

import { Action, Card, PageHeading, Status } from "@/components/workspace-ui";
import { Link } from "@/i18n/navigation";
import type { Sales } from "@/shop/products/order";
import type { Preferences } from "@/shop/settings/preferences";
import DeleteProduct from "./delete";
import Shopfront, { SalesCard } from "./shopfront";
import { FieldLabel } from "@/components/field-label";
import { useToastAfter } from "@/components/toast/toast";
import {
  startTransition,
  useActionState,
  useEffect,
  useMemo,
  useState,
  useTransition,
} from "react";
import { Flex, Text, TextArea } from "@radix-ui/themes";
import { useLocale, useTranslations } from "next-intl";
import { ZodStandardJSONSchemaPayload } from "zod/v4/core";

import { draftMaterial, readMaterial } from "@/components/material-fields";
import type { MaterialRule } from "@/shop/materials";
import Materials, { materialPreview } from "./materials";
import type { Version } from "@/shop/products/versions";
import History from "./history";
import Settings from "./settings";
import { productSchema } from "@/db/validation";

import {
  generateProductDraftAction,
  GenerateProductDraftState,
  saveProductAction,
} from "../actions";
import MonacoInput from "@/components/monaco";

export type Tab =
  | "settings"
  | "basics"
  | "sizes"
  | "options"
  | "materials"
  | "history"
  | "json";

const ProductForm = ({
  id,
  title,
  visible,
  slug,
  start,
  sales,
  limits,
  enableDrafts,
  schema,
  value,
  rules,
  updated,
  versions,
}: {
  id: string;
  title: string;
  /** Nothing for a product that does not exist yet. */
  visible?: boolean;
  slug?: string;
  start?: string;
  sales?: Sales;
  limits: Preferences["margin"];
  enableDrafts: boolean;
  schema: ZodStandardJSONSchemaPayload<typeof productSchema>;
  value: string;
  rules: MaterialRule[];
  updated?: string;
  versions: Version[];
}) => {
  const t = useTranslations("Products");
  const labels = useTranslations("Settings");
  const materials = useTranslations("Materials");
  const sk = useLocale() === "sk";
  const mode = id === "new" ? "create" : "update";
  const tabs: [Tab, string][] =
    mode === "create"
      ? [
          ["settings", labels("settings")],
          ["json", labels("advanced")],
        ]
      : [
          ["basics", sk ? "Základ" : "Basics"],
          ["sizes", sk ? "Rozmery a ceny" : "Sizes and prices"],
          ["options", sk ? "Možnosti" : "Options"],
          ["materials", materials("tab")],
          ["history", sk ? "História" : "History"],
          ["json", labels("advanced")],
        ];
  const [tab, setTab] = useState<Tab>(
    () =>
      tabs.find(([key]) => key === start)?.[0] ??
      (mode === "create" ? "settings" : "sizes"),
  );
  const advanced = tab === "json";
  const [review, setReview] = useState(false);
  const [monaco, setMonaco] = useState(false);
  const [drafts, setDrafts] = useState(() => rules.map(draftMaterial));
  const [editedJson, setEditedJson] = useState(false);
  const [changed, setChanged] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [editorValue, setEditorValue] = useState(value);
  const [aiState, setAiState] = useState({} as GenerateProductDraftState);
  const [isGenerating, startGenerating] = useTransition();

  const preview = useMemo(
    () =>
      mode === "update" && !advanced
        ? materialPreview(editorValue, drafts)
        : undefined,
    [mode, advanced, editorValue, drafts],
  );
  function materialNotice() {
    if (!preview?.ok || tab === "materials") return;
    if (!preview.variants) return materials("checkRows");
    if (!/(^|[^.\w])materialCost\b/.test(preview.product.pricing.formula ?? ""))
      return;
    const { missing } = preview.variants;
    if (!missing) return materials("paged");
    if (missing.length) return materials("unpriced", { count: missing.length });
  }
  const notice = materialNotice();
  const image = preview?.ok
    ? (JSON.parse(editorValue) as { image?: string }).image
    : undefined;

  const [actionState, action, actionPending] = useActionState(
    saveProductAction,
    { message: "" },
  );

  const saved = !changed && !actionPending && actionState.result === "success";
  useToastAfter(actionPending, () => {
    if (changed || actionState.result !== "error") return null;
    return { type: "error", message: labels(actionState.message) };
  });

  /** `whole` when more than the sizes and options has changed. */
  function edit(value: string, whole = advanced) {
    setChanged(true);
    setEditorValue(value);
    if (whole) setEditedJson(true);
  }

  useEffect(() => {
    if (!changed) return;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    addEventListener("beforeunload", ask);
    return () => removeEventListener("beforeunload", ask);
  }, [changed]);

  return (
    <div>
      <PageHeading
        title={title}
        back={{ href: "/products", label: t("title") }}
        status={
          <>
            {visible !== undefined && (
              <Status tone={visible ? "ok" : "quiet"}>
                {t(visible ? "active" : "draft")}
              </Status>
            )}
            {changed && (
              <Status tone="warn">
                {sk ? "Neuložené zmeny" : "Unsaved changes"}
              </Status>
            )}
          </>
        }
      >
        {mode === "update" && <DeleteProduct id={id} name={title} />}
        {visible && slug && (
          <Action asChild>
            <Link
              prefetch={false}
              target="_blank"
              href={{ pathname: "/product/[slug]", params: { slug } }}
            >
              {sk ? "Otvoriť v obchode" : "Open in the shop"}
            </Link>
          </Action>
        )}
      </PageHeading>
      <div className="sticky top-[3.75rem] z-[2] mb-5 mt-2 bg-[var(--page)] pt-2 lg:top-0">
        <div className="flex items-center gap-3 border-b border-[var(--line)]">
          <nav className="tabs min-w-0 flex-1 !border-b-0">
            {tabs.map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-current={key === tab ? "true" : undefined}
                onClick={() => {
                  setReview(false);
                  setTab(key);
                }}
              >
                {label}
              </button>
            ))}
          </nav>
          <Action
            kind="main"
            type="submit"
            form="save-product"
            className="mb-1.5 shrink-0"
            loading={actionPending}
            disabled={isGenerating || saved}
          >
            <span aria-live="polite">
              {saved ? labels("saved") : t("save")}
            </span>
          </Action>
        </div>
      </div>
      <div
        className={
          advanced || (mode === "create" && !enableDrafts)
            ? "grid gap-5"
            : "grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_18rem]"
        }
      >
        <form
          id="save-product"
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            setChanged(false);
            startTransition(() => action(data));
          }}
        >
          <input type="hidden" name="id" value={id === "new" ? "" : id} />
          <input type="hidden" name="updated" value={updated} />
          <input
            type="hidden"
            name="materialRules"
            value={JSON.stringify(drafts.map(readMaterial))}
          />
          <input
            type="hidden"
            name="settingsOnly"
            value={String(!editedJson && mode === "update")}
          />
          {advanced ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-xl font-semibold">{t("definition")}</h2>
                <Action type="button" onClick={() => setMonaco(!monaco)}>
                  {t(monaco ? "plain" : "monaco")}
                </Action>
              </div>
              {monaco ? (
                <MonacoInput
                  name="values"
                  defaultValue={editorValue}
                  value={editorValue}
                  onChangeValue={edit}
                  schema={schema}
                />
              ) : (
                <textarea
                  aria-label={t("definition")}
                  spellCheck={false}
                  autoCapitalize="none"
                  autoCorrect="off"
                  className="h-[55vh] w-full rounded-3 border border-gray-7 bg-gray-2 p-4 font-mono text-sm leading-6"
                  name="values"
                  value={editorValue}
                  onChange={(event) => edit(event.target.value)}
                />
              )}
            </div>
          ) : (
            <fieldset disabled={actionPending} className="min-w-0">
              <input type="hidden" name="values" value={editorValue} />
              {notice && (
                <button
                  type="button"
                  className="mb-5 flex min-h-11 w-full flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--note-line)] bg-[var(--note)] px-4 py-2 text-left"
                  onClick={() => {
                    setReview(!!(preview?.ok && preview.variants));
                    setTab("materials");
                  }}
                >
                  <span>{notice}</span>
                  <span className="font-medium underline underline-offset-4">
                    {materials("review")}
                  </span>
                </button>
              )}
              {tab === "history" && updated ? (
                <History
                  id={id}
                  updated={updated}
                  versions={versions}
                  unsaved={changed}
                  sk={sk}
                />
              ) : tab === "materials" && preview ? (
                <Materials
                  preview={preview}
                  review={review}
                  drafts={drafts}
                  change={(next) => {
                    setDrafts(next);
                    setChanged(true);
                  }}
                />
              ) : (
                <Settings
                  value={editorValue}
                  onChange={edit}
                  creating={mode === "create"}
                  part={tab}
                  product={preview?.ok ? preview.product : undefined}
                  limits={limits}
                />
              )}
            </fieldset>
          )}
        </form>
        <aside className="grid min-w-0 items-start gap-5 md:max-lg:grid-cols-2">
          {mode === "update" && !advanced && preview?.ok && (
            <Shopfront product={preview.product} image={image} />
          )}
          {mode === "update" && !advanced && <SalesCard sales={sales} />}
          {enableDrafts && (
            <Card tone="task" title={sk ? "Upraviť s AI" : "Change with AI"}>
              <form
                action={(formData) => {
                  startGenerating(async () => {
                    const nextState = await generateProductDraftAction(
                      undefined,
                      formData,
                    );
                    setAiState(nextState);

                    if (nextState.result === "success" && nextState.values) {
                      edit(nextState.values, true);
                    }
                  });
                }}
              >
                <Flex direction="column" gap="3">
                  <Text as="label" htmlFor="prompt" size="2" weight="medium">
                    <FieldLabel required>
                      {mode === "create"
                        ? t("aiPromptCreate")
                        : t("aiPromptUpdate")}
                    </FieldLabel>
                  </Text>

                  <TextArea
                    id="prompt"
                    name="prompt"
                    value={prompt}
                    onChange={(event) => setPrompt(event.target.value)}
                    placeholder={t("aiPromptPlaceholder")}
                    rows={4}
                  />

                  <input type="hidden" name="mode" value={mode} />
                  <input
                    type="hidden"
                    name="currentValues"
                    value={editorValue}
                  />

                  <Flex justify="between" align="center" gap="3" wrap="wrap">
                    <Text size="1" color="gray">
                      {t("aiHelp")}
                    </Text>

                    <Action
                      type="submit"
                      loading={isGenerating}
                      disabled={!prompt.trim()}
                    >
                      {mode === "create"
                        ? t("generateDraft")
                        : t("applyAiUpdate")}
                    </Action>
                  </Flex>
                </Flex>
              </form>

              {aiState.result === "error" ? (
                <Card tone="danger" role="alert">
                  <p>
                    {aiState.message}
                    {aiState.issues?.length
                      ? ` (${aiState.issues.join(", ")})`
                      : ""}
                  </p>
                </Card>
              ) : null}
            </Card>
          )}
        </aside>
      </div>
    </div>
  );
};

export default ProductForm;

"use client";

import { FieldLabel } from "@/components/field-label";
import { useToastAfter } from "@/components/toast/toast";
import {
  startTransition,
  useActionState,
  useMemo,
  useState,
  useTransition,
} from "react";
import {
  Button,
  Callout,
  Flex,
  Text,
  TextArea,
  SegmentedControl,
} from "@radix-ui/themes";
import { useTranslations } from "next-intl";
import { ExclamationCircleIcon } from "@heroicons/react/24/solid";
import { ZodStandardJSONSchemaPayload } from "zod/v4/core";

import { draftMaterial, readMaterial } from "@/components/material-fields";
import type { MaterialRule } from "@/shop/materials";
import Materials, { materialPreview } from "./materials";
import Settings from "./settings";
import { productSchema } from "@/db/validation";

import {
  generateProductDraftAction,
  GenerateProductDraftState,
  saveProductAction,
} from "../actions";
import MonacoInput from "@/components/monaco";

const ProductForm = ({
  id,
  enableDrafts,
  schema,
  value,
  rules,
  updated,
}: {
  id?: string;
  enableDrafts: boolean;
  schema: ZodStandardJSONSchemaPayload<typeof productSchema>;
  value: string;
  rules: MaterialRule[];
  updated?: string;
}) => {
  const t = useTranslations("Products");
  const labels = useTranslations("Settings");
  const materials = useTranslations("Materials");
  const [tab, setTab] = useState("settings");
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
  const mode = id === "new" ? "create" : "update";

  const preview = useMemo(
    () =>
      mode === "update" && !advanced
        ? materialPreview(editorValue, drafts)
        : undefined,
    [mode, advanced, editorValue, drafts],
  );
  function materialNotice() {
    if (!preview?.ok || tab !== "settings") return;
    if (!preview.variants) return materials("checkRows");
    if (!/(^|[^.\w])materialCost\b/.test(preview.product.pricing.formula ?? ""))
      return;
    const { missing } = preview.variants;
    if (!missing) return materials("paged");
    if (missing.length) return materials("unpriced", { count: missing.length });
  }
  const notice = materialNotice();

  const [actionState, action, actionPending] = useActionState(
    saveProductAction,
    { message: "" },
  );

  const saved = !changed && !actionPending && actionState.result === "success";
  useToastAfter(actionPending, () => {
    if (changed || actionState.result !== "error") return null;
    return { type: "error", message: labels(actionState.message) };
  });

  function edit(value: string) {
    setChanged(true);
    setEditorValue(value);
    if (advanced) setEditedJson(true);
  }

  return (
    <Flex direction="column" gap="4">
      <div className="sticky top-[72px] z-[1] mb-1 mt-2 border-b border-gray-6 bg-panel-solid py-3 md:top-[75px]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SegmentedControl.Root
            className="min-w-0 !max-w-full flex-1 max-[375px]:basis-full xs:flex-none max-xs:[&_.rt-SegmentedControlItemLabel]:!px-1"
            value={tab}
            onValueChange={(next) => {
              setReview(false);
              setTab(next);
            }}
          >
            <SegmentedControl.Item value="settings">
              {labels("settings")}
            </SegmentedControl.Item>
            {mode === "update" && (
              <SegmentedControl.Item value="materials">
                {materials("tab")}
              </SegmentedControl.Item>
            )}
            <SegmentedControl.Item value="json">
              <span className="sm:hidden">JSON</span>
              <span className="hidden sm:inline">{labels("advanced")}</span>
            </SegmentedControl.Item>
          </SegmentedControl.Root>
          <Button
            type="submit"
            form="save-product"
            size="3"
            className="ml-auto font-semibold"
            loading={actionPending}
            disabled={isGenerating || saved}
          >
            <span aria-live="polite">
              {saved ? labels("saved") : t("save")}
            </span>
          </Button>
        </div>
      </div>
      {advanced && enableDrafts && (
        <>
          <form
            action={(formData) => {
              startGenerating(async () => {
                const nextState = await generateProductDraftAction(
                  undefined,
                  formData,
                );
                setAiState(nextState);

                if (nextState.result === "success" && nextState.values) {
                  edit(nextState.values);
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
              <input type="hidden" name="currentValues" value={editorValue} />

              <Flex justify="between" align="center" gap="3" wrap="wrap">
                <Text size="1" color="gray">
                  {t("aiHelp")}
                </Text>

                <Button
                  type="submit"
                  variant="soft"
                  loading={isGenerating}
                  disabled={!prompt.trim()}
                >
                  {mode === "create" ? t("generateDraft") : t("applyAiUpdate")}
                </Button>
              </Flex>
            </Flex>
          </form>

          {aiState.result === "error" ? (
            <Callout.Root
              variant="surface"
              color="red"
              highContrast
              role="alert"
            >
              <Callout.Icon>
                <ExclamationCircleIcon className="size-4" />
              </Callout.Icon>
              <Callout.Text>
                {aiState.message}
                {aiState.issues?.length
                  ? ` (${aiState.issues.join(", ")})`
                  : ""}
              </Callout.Text>
            </Callout.Root>
          ) : null}
        </>
      )}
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
              <Button
                type="button"
                color="gray"
                variant="soft"
                onClick={() => setMonaco(!monaco)}
              >
                {t(monaco ? "plain" : "monaco")}
              </Button>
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
                className="mb-5 flex min-h-11 w-full flex-wrap items-center justify-between gap-2 rounded-3 bg-yellow-3 px-3 py-2 text-left text-sm text-yellow-12"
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
            {tab === "materials" && preview ? (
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
              />
            )}
          </fieldset>
        )}
      </form>
    </Flex>
  );
};

export default ProductForm;

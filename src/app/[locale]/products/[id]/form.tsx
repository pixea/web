"use client";

import {
  startTransition,
  useActionState,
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
import { ExclamationCircleIcon, SparklesIcon } from "@heroicons/react/24/solid";
import { ZodStandardJSONSchemaPayload } from "zod/v4/core";

import { draftMaterial, readMaterial } from "@/components/material-fields";
import type { MaterialRule } from "@/shop/materials";
import Materials from "./materials";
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
  schema,
  value,
  rules,
  updated,
}: {
  id?: string;
  schema: ZodStandardJSONSchemaPayload<typeof productSchema>;
  value: string;
  rules: MaterialRule[];
  updated?: string;
}) => {
  const t = useTranslations("Products");
  const labels = useTranslations("Settings");
  const materials = useTranslations("Materials");
  const [tab, setTab] = useState(id === "new" ? "json" : "settings");
  const advanced = tab === "json";
  const [drafts, setDrafts] = useState(() => rules.map(draftMaterial));
  const [editedJson, setEditedJson] = useState(false);
  const [changed, setChanged] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [editorValue, setEditorValue] = useState(value);
  const [aiState, setAiState] = useState({} as GenerateProductDraftState);
  const [isGenerating, startGenerating] = useTransition();
  const mode = id === "new" ? "create" : "update";

  const [actionState, action, actionPending] = useActionState(
    saveProductAction,
    { message: "" },
  );

  const saved = !changed && !actionPending && actionState.result === "success";

  function edit(value: string) {
    setChanged(true);
    setEditorValue(value);
    if (advanced) setEditedJson(true);
  }

  return (
    <Flex direction="column" gap="4">
      <div className="sticky top-[72px] z-[1] border-b border-gray-6 bg-gray-1 py-3 md:top-[75px]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {mode === "update" && (
            <SegmentedControl.Root
              className="min-w-0"
              value={tab}
              onValueChange={setTab}
            >
              <SegmentedControl.Item value="settings">
                {labels("settings")}
              </SegmentedControl.Item>
              <SegmentedControl.Item value="materials">
                {materials("tab")}
              </SegmentedControl.Item>
              <SegmentedControl.Item value="json">
                <span className="sm:hidden">JSON</span>
                <span className="hidden sm:inline">{labels("advanced")}</span>
              </SegmentedControl.Item>
            </SegmentedControl.Root>
          )}
          <Button
            type="submit"
            form="save-product"
            size="3"
            className="font-semibold"
            loading={actionPending}
            disabled={isGenerating || saved}
          >
            <span aria-live="polite">
              {saved ? labels("saved") : t("save")}
            </span>
          </Button>
        </div>
        {!changed && !actionPending && actionState.result === "error" && (
          <Text as="p" mt="2" color="red" role="alert">
            {labels(actionState.message)}
          </Text>
        )}
      </div>
      {advanced && (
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
              <Text as="label" size="2" weight="medium">
                {mode === "create" ? t("aiPromptCreate") : t("aiPromptUpdate")}
              </Text>

              <TextArea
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
                  <SparklesIcon className="size-4" />
                  {mode === "create" ? t("generateDraft") : t("applyAiUpdate")}
                </Button>
              </Flex>
            </Flex>
          </form>

          {aiState.result === "error" ? (
            <Callout.Root variant="surface" color="red" role="alert">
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
          <MonacoInput
            name="values"
            defaultValue={editorValue}
            value={editorValue}
            onChangeValue={edit}
            schema={schema}
          />
        ) : (
          <fieldset disabled={actionPending}>
            <input type="hidden" name="values" value={editorValue} />
            {tab === "materials" ? (
              <Materials
                value={editorValue}
                drafts={drafts}
                change={(next) => {
                  setDrafts(next);
                  setChanged(true);
                }}
              />
            ) : (
              <Settings value={editorValue} onChange={edit} />
            )}
          </fieldset>
        )}
      </form>
    </Flex>
  );
};

export default ProductForm;
